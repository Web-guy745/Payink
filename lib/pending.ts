// Pending-payment persistence and receipt-status logic.
//
// A payment is written to localStorage the moment its transaction hash is
// known, before waiting for it to settle. If the tab closes or the RPC
// times out in that window, reopening the link reconciles the record
// against the chain instead of offering Pay again or losing the ephemeral
// key a private recipient needs. The record is cleared only once the
// payment (and, for private recipients, the announcement) is confirmed
// successful on Ink Sepolia, or once the payment is known to have reverted.

import type { Address, Hex } from "viem";
import type { Receipt } from "./payink";

export const PENDING_KEY = "payink-pending-payment";

export type TxStatus = "success" | "reverted";

/** Everything needed to finish or retry a payment after an interruption. */
export type PendingPayment = {
  v: 1;
  linkId: string;
  amount: string;
  asset: string;
  memo?: string;
  txHash: Hex;
  /** Public recipient, or the stealth address in private mode. */
  recipient?: Address;
  privateRecipient: boolean;
  stealthAddress?: Address;
  ephemeralPubKey?: Hex;
  viewTag?: number;
  /** Set before waiting on the announcement, so a tab close mid-announce resumes too. */
  announceTxHash?: Hex;
  createdAt: number;
  chainId: number;
};

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const PUBKEY_RE = /^0x[0-9a-fA-F]{66}$/;

/** Parse a stored pending record; anything malformed reads as no record. */
export function parsePending(raw: string | null): PendingPayment | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<PendingPayment>;
    if (p.v !== 1) return null;
    if (typeof p.linkId !== "string" || !p.linkId) return null;
    if (typeof p.amount !== "string" || !(Number(p.amount) > 0)) return null;
    if (typeof p.asset !== "string" || !p.asset) return null;
    if (typeof p.txHash !== "string" || !HASH_RE.test(p.txHash)) return null;
    if (typeof p.privateRecipient !== "boolean") return null;
    if (typeof p.createdAt !== "number" || !Number.isFinite(p.createdAt)) return null;
    if (typeof p.chainId !== "number") return null;
    if (p.recipient !== undefined && !ADDRESS_RE.test(p.recipient)) return null;
    if (p.stealthAddress !== undefined && !ADDRESS_RE.test(p.stealthAddress)) return null;
    if (p.ephemeralPubKey !== undefined && !PUBKEY_RE.test(p.ephemeralPubKey)) return null;
    if (p.viewTag !== undefined && (!Number.isInteger(p.viewTag) || p.viewTag < 0 || p.viewTag > 255)) return null;
    if (p.announceTxHash !== undefined && !HASH_RE.test(p.announceTxHash)) return null;
    // A private payment without its announcement data could never be
    // finished, so do not pretend the record is resumable.
    if (p.privateRecipient && (!p.stealthAddress || !p.ephemeralPubKey)) return null;
    return p as PendingPayment;
  } catch {
    return null;
  }
}

export function loadPending(storage: StorageLike): PendingPayment | null {
  try { return parsePending(storage.getItem(PENDING_KEY)); } catch { return null; }
}

export function savePending(storage: StorageLike, pending: PendingPayment): void {
  try { storage.setItem(PENDING_KEY, JSON.stringify(pending)); } catch { /* storage unavailable */ }
}

/** Clear only the record for this transaction, never a newer payment's. */
export function clearPending(storage: StorageLike, txHash: string): void {
  const current = loadPending(storage);
  if (current && current.txHash.toLowerCase() === txHash.toLowerCase()) {
    try { storage.removeItem(PENDING_KEY); } catch { /* storage unavailable */ }
  }
}

/** The pending record guarding this link, if any. While one exists, Pay stays blocked. */
export function pendingForLink(pending: PendingPayment | null, linkId: string): PendingPayment | null {
  return pending && pending.linkId === linkId ? pending : null;
}

export function receiptToPending(r: Receipt): PendingPayment {
  return {
    v: 1, linkId: r.linkId, amount: r.amount, asset: r.asset, memo: r.memo,
    txHash: r.txHash, recipient: r.stealthAddress, privateRecipient: r.privateRecipient,
    stealthAddress: r.stealthAddress, ephemeralPubKey: r.ephemeralPubKey, viewTag: r.viewTag,
    announceTxHash: r.announceTxHash, createdAt: r.paidAt, chainId: r.chainId,
  };
}

export function pendingToReceipt(p: PendingPayment): Receipt {
  return {
    v: 1, linkId: p.linkId, amount: p.amount, asset: p.asset, memo: p.memo,
    txHash: p.txHash, privateRecipient: p.privateRecipient,
    stealthAddress: p.stealthAddress, announceTxHash: p.announceTxHash,
    ephemeralPubKey: p.ephemeralPubKey, viewTag: p.viewTag,
    paidAt: p.createdAt, chainId: p.chainId,
  };
}

/**
 * Throw unless the transaction actually succeeded. waitForTransactionReceipt
 * resolves for reverted transactions too, so status must always be checked
 * before anything is called paid or announced.
 */
export function assertTxSuccess(status: TxStatus, what: "payment" | "announcement"): void {
  if (status !== "success") {
    throw new Error(
      what === "payment"
        ? "payment reverted on Ink Sepolia"
        : "announcement reverted on Ink Sepolia",
    );
  }
}

export type ReconcileDecision =
  | "wait"             // payment not settled / status unknown: keep the record, keep Pay blocked
  | "clear-reverted"   // payment reverted: no funds moved, drop the record, allow paying again
  | "finish"           // fully done: store the receipt and clear the record
  | "announce"         // paid privately, announcement still owed: offer the retry
  | "check-announce";  // announcement was sent: its status decides finish vs announce

/**
 * Decide what a resumed pending payment needs, from on-chain statuses.
 * A null status means "not known yet" (still pending or RPC failure) and
 * must never be treated as success or failure.
 */
export function reconcileDecision(
  pending: PendingPayment,
  paymentStatus: TxStatus | null,
  announceStatus: TxStatus | null = null,
): ReconcileDecision {
  if (paymentStatus === null) return "wait";
  if (paymentStatus === "reverted") return "clear-reverted";
  if (!pending.privateRecipient) return "finish";
  if (!pending.announceTxHash) return "announce";
  if (announceStatus === null) return "check-announce";
  return announceStatus === "success" ? "finish" : "announce";
}

// ---- dashboard totals ----
// Receipts stored on this device are payments this wallet made, so totals
// over them are "paid", never "received". The labels live here so the
// wording and the maths cannot drift apart.

export const PAID_LABEL = "Paid";
export const RECENT_RECEIPTS_LABEL = "Recent receipts";

/** Sum of payer receipts in the given month (defaults to the current one). */
export function totalPaidInMonth(receipts: Receipt[], now = new Date()): number {
  return receipts
    .filter((r) => {
      const d = new Date(r.paidAt);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    })
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
}
