import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { getAddress, isAddress, parseEther, parseUnits, type Address, type Hex } from "viem";

export const INK_SEPOLIA = {
  id: 763373,
  name: "Ink Sepolia",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc-gel-sepolia.inkonchain.com"] } },
  blockExplorers: { default: { name: "Ink Sepolia Explorer", url: "https://explorer-sepolia.inkonchain.com" } },
  testnet: true,
} as const;

export const ERC5564_ANNOUNCER: Address = "0x55649E01B5Df198D18D95b5cc5051630cfD45564";
export const ERC6538_REGISTRY: Address = "0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538";

// Optional ERC-20 (e.g. a testnet stablecoin you control). No address is
// guessed: set NEXT_PUBLIC_TOKEN_ADDRESS / _SYMBOL / _DECIMALS to enable.
export const TOKEN = process.env.NEXT_PUBLIC_TOKEN_ADDRESS && isAddress(process.env.NEXT_PUBLIC_TOKEN_ADDRESS)
  ? { address: getAddress(process.env.NEXT_PUBLIC_TOKEN_ADDRESS), symbol: process.env.NEXT_PUBLIC_TOKEN_SYMBOL || "TOKEN", decimals: Number(process.env.NEXT_PUBLIC_TOKEN_DECIMALS || 6) }
  : null;

export type PaymentLink = {
  v: 1;
  id: string;
  amount: string; // human units
  asset: "ETH" | "TOKEN";
  memo?: string;
  recipient?: Address; // public mode
  metaAddress?: string; // private mode: st:eth:0x<66 bytes>
  createdAt: number;
  expiresAt?: number | null;
};

export type Receipt = {
  v: 1; linkId: string; amount: string; asset: string; memo?: string;
  txHash: Hex; privateRecipient: boolean; stealthAddress?: Address;
  announceTxHash?: Hex; paidAt: number; chainId: number;
  // Kept so a failed ERC-5564 announcement can be retried from the receipt.
  ephemeralPubKey?: Hex; viewTag?: number;
};

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

export function encodePayload(obj: unknown): string { return b64url(JSON.stringify(obj)); }
export function decodePayload<T>(s: string): T { return JSON.parse(unb64url(s)) as T; }

export function validateAmount(amount: string): string | null {
  if (!amount?.trim()) return "Enter an amount.";
  if (!/^\d+(\.\d+)?$/.test(amount.trim())) return "Use numbers only, like 0.01.";
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return "Enter an amount greater than zero.";
  if (amt > 1_000_000) return "That amount looks too large for a testnet link.";
  const decimals = amount.trim().split(".")[1]?.length || 0;
  if (decimals > 18) return "Too many decimal places (max 18).";
  return null;
}

export function validateLink(l: PaymentLink): string | null {
  if (l.v !== 1) return "Unsupported link version.";
  const amountError = validateAmount(l.amount);
  if (amountError) return amountError;
  if (l.asset === "TOKEN" && !TOKEN) return "Token payments are not configured on this deployment.";
  if (l.metaAddress) { try { parseMetaAddress(l.metaAddress); } catch { return "That private address is not valid."; } }
  else if (!l.recipient || !isAddress(l.recipient)) return "Enter a valid recipient address.";
  if (l.memo && l.memo.length > 80) return "Memo is too long (max 80 characters).";
  return null;
}

export function amountToWei(l: Pick<PaymentLink, "amount" | "asset">): bigint {
  return l.asset === "ETH" ? parseEther(l.amount) : parseUnits(l.amount, TOKEN!.decimals);
}
export function assetSymbol(l: Pick<PaymentLink, "asset">): string {
  return l.asset === "ETH" ? "ETH" : TOKEN!.symbol;
}

// ---- ERC-5564 stealth (secp256k1, scheme 1) ----
const hexToBytes = (h: string) => Uint8Array.from(h.replace(/^0x/, "").match(/.{2}/g)!.map((b) => parseInt(b, 16)));
const bytesToHex = (b: Uint8Array) => "0x" + Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");

export function generateStealthKeys() {
  const spendingPriv = secp256k1.utils.randomPrivateKey();
  const viewingPriv = secp256k1.utils.randomPrivateKey();
  const spendingPub = secp256k1.getPublicKey(spendingPriv, true);
  const viewingPub = secp256k1.getPublicKey(viewingPriv, true);
  const meta = new Uint8Array(66); meta.set(spendingPub, 0); meta.set(viewingPub, 33);
  return {
    metaAddress: "st:eth:" + bytesToHex(meta),
    spendingPriv: bytesToHex(spendingPriv), viewingPriv: bytesToHex(viewingPriv),
  };
}

export function parseMetaAddress(meta: string): { spendingPub: Uint8Array; viewingPub: Uint8Array } {
  const clean = meta.trim().replace(/^st:eth:/i, "");
  if (!/^0x[0-9a-fA-F]{132}$/.test(clean)) throw new Error("bad meta-address");
  const bytes = hexToBytes(clean);
  return { spendingPub: bytes.slice(0, 33), viewingPub: bytes.slice(33, 66) };
}

/** Payer side: derive a fresh one-time stealth address. */
export function deriveStealthAddress(metaAddress: string) {
  const { spendingPub, viewingPub } = parseMetaAddress(metaAddress);
  const ephemeralPriv = secp256k1.utils.randomPrivateKey();
  const ephemeralPub = secp256k1.getPublicKey(ephemeralPriv, true);
  const shared = secp256k1.getSharedSecret(ephemeralPriv, viewingPub, true); // compressed point
  const hashed = keccak_256(shared);
  const viewTag = hashed[0];
  const stealthPub = secp256k1.ProjectivePoint.fromHex(spendingPub)
    .add(secp256k1.ProjectivePoint.fromPrivateKey(hashed));
  const uncompressed = stealthPub.toRawBytes(false); // 65 bytes, 0x04 prefix
  const address = getAddress(bytesToHex(keccak_256(uncompressed.slice(1)).slice(12)));
  return { stealthAddress: address, ephemeralPubKey: bytesToHex(ephemeralPub) as Hex, viewTag };
}

/** Recipient side check (used in tests / future scanner): does an announcement belong to me, and what is the stealth private key? */
export function checkAnnouncement(viewingPrivHex: string, spendingPrivHex: string, ephemeralPubHex: string, viewTag: number) {
  const shared = secp256k1.getSharedSecret(hexToBytes(viewingPrivHex), hexToBytes(ephemeralPubHex), true);
  const hashed = keccak_256(shared);
  if (hashed[0] !== viewTag) return null;
  const n = secp256k1.CURVE.n;
  const toBig = (b: Uint8Array) => BigInt(bytesToHex(b));
  const stealthPriv = (toBig(hexToBytes(spendingPrivHex)) + toBig(hashed)) % n;
  const privBytes = hexToBytes("0x" + stealthPriv.toString(16).padStart(64, "0"));
  const pub = secp256k1.getPublicKey(privBytes, false);
  const address = getAddress(bytesToHex(keccak_256(pub.slice(1)).slice(12)));
  return { stealthAddress: address, stealthPriv: bytesToHex(privBytes) };
}

export const announcerAbi = [{
  type: "function", name: "announce", stateMutability: "nonpayable",
  inputs: [
    { name: "schemeId", type: "uint256" }, { name: "stealthAddress", type: "address" },
    { name: "ephemeralPubKey", type: "bytes" }, { name: "metadata", type: "bytes" },
  ], outputs: [],
}] as const;

export const erc20Abi = [{
  type: "function", name: "transfer", stateMutability: "nonpayable",
  inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }],
  outputs: [{ name: "", type: "bool" }],
}] as const;

export function explorerTx(hash: string) { return `${INK_SEPOLIA.blockExplorers.default.url}/tx/${hash}`; }
export function shortAddr(a: string) { return `${a.slice(0, 6)}…${a.slice(-4)}`; }
