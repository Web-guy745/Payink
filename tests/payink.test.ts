import { describe, it, expect } from "vitest";
import { encodePayload, decodePayload, validateLink, amountToWei, generateStealthKeys, deriveStealthAddress, checkAnnouncement, INK_SEPOLIA, type PaymentLink } from "../lib/payink";

const base: PaymentLink = { v: 1, id: "abc", amount: "0.01", asset: "ETH", recipient: "0x1111111111111111111111111111111111111111", createdAt: 1 };

describe("chain config", () => {
  it("is Ink Sepolia testnet only", () => { expect(INK_SEPOLIA.id).toBe(763373); expect(INK_SEPOLIA.testnet).toBe(true); });
});
describe("link payload", () => {
  it("round-trips through URL-safe encoding", () => {
    const enc = encodePayload({ ...base, memo: "Invoice #42 — café" });
    expect(enc).not.toMatch(/[+/=]/);
    expect(decodePayload<PaymentLink>(enc).memo).toBe("Invoice #42 — café");
  });
  it("validates amount and recipient", () => {
    expect(validateLink(base)).toBeNull();
    expect(validateLink({ ...base, amount: "0" })).toMatch(/greater than zero/);
    expect(validateLink({ ...base, amount: "-1" })).toMatch(/numbers only/);
    expect(validateLink({ ...base, amount: "1e3" })).toMatch(/numbers only/);
    expect(validateLink({ ...base, amount: "" })).toMatch(/Enter an amount/);
    expect(validateLink({ ...base, recipient: "0x123" as never })).toMatch(/valid recipient/);
  });
  it("converts ETH amount to wei", () => { expect(amountToWei(base)).toBe(10_000_000_000_000_000n); });
});
describe("private recipient (ERC-5564 stealth)", () => {
  it("payer-derived stealth address is recoverable only by recipient keys", () => {
    const keys = generateStealthKeys();
    const { stealthAddress, ephemeralPubKey, viewTag } = deriveStealthAddress(keys.metaAddress);
    const found = checkAnnouncement(keys.viewingPriv, keys.spendingPriv, ephemeralPubKey, viewTag);
    expect(found?.stealthAddress).toBe(stealthAddress);
    // wrong view tag is filtered out
    expect(checkAnnouncement(keys.viewingPriv, keys.spendingPriv, ephemeralPubKey, (viewTag + 1) % 256)).toBeNull();
    // a stranger's keys do not recover the same address
    const stranger = generateStealthKeys();
    const other = checkAnnouncement(stranger.viewingPriv, stranger.spendingPriv, ephemeralPubKey, viewTag);
    expect(other?.stealthAddress).not.toBe(stealthAddress);
  });
  it("each payment gets a fresh address", () => {
    const keys = generateStealthKeys();
    const a = deriveStealthAddress(keys.metaAddress).stealthAddress;
    const b = deriveStealthAddress(keys.metaAddress).stealthAddress;
    expect(a).not.toBe(b);
  });
  it("private link validates, malformed meta-address rejected", () => {
    const keys = generateStealthKeys();
    expect(validateLink({ ...base, recipient: undefined, metaAddress: keys.metaAddress })).toBeNull();
    expect(validateLink({ ...base, recipient: undefined, metaAddress: "st:eth:0x1234" })).toMatch(/not valid/);
  });
});
