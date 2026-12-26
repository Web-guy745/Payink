import { describe, it, expect } from "vitest";
import {
  assertTxSuccess, clearPending, loadPending, parsePending, pendingForLink,
  pendingToReceipt, receiptToPending, reconcileDecision, savePending,
  totalPaidInMonth, PAID_LABEL, RECENT_RECEIPTS_LABEL,
  type PendingPayment, type StorageLike,
} from "../lib/pending";
import { friendlyWalletError } from "../lib/errors";
import type { Receipt } from "../lib/payink";

const HASH = "0x" + "ab".repeat(32);
const ANNOUNCE_HASH = "0x" + "cd".repeat(32);
const STEALTH = "0x1111111111111111111111111111111111111111";
const PUBKEY = "0x02" + "11".repeat(32);

const pub: PendingPayment = {
  v: 1, linkId: "link-1", amount: "0.001", asset: "ETH", txHash: HASH as never,
  recipient: STEALTH as never, privateRecipient: false, createdAt: 1_700_000_000_000,
  chainId: 763373,
};
const priv: PendingPayment = {
  ...pub, privateRecipient: true, stealthAddress: STEALTH as never,
  ephemeralPubKey: PUBKEY as never, viewTag: 7,
};

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v); },
    removeItem: (k) => { data.delete(k); },
  };
}

describe("receipt status handling", () => {
  it("accepts success and throws on revert, per step", () => {
    expect(() => assertTxSuccess("success", "payment")).not.toThrow();
    expect(() => assertTxSuccess("success", "announcement")).not.toThrow();
    expect(() => assertTxSuccess("reverted", "payment")).toThrow(/payment reverted/);
    expect(() => assertTxSuccess("reverted", "announcement")).toThrow(/announcement reverted/);
  });
  it("maps reverts to honest copy that says no funds moved", () => {
    const pay = friendlyWalletError(new Error("payment reverted on Ink Sepolia"));
    expect(pay.kind).toBe("reverted");
    expect(pay.message).toMatch(/No funds moved/);
    expect(pay.message).toMatch(/no receipt was stored/);
    const ann = friendlyWalletError(new Error("announcement reverted on Ink Sepolia"));
    expect(ann.message).toMatch(/recipient cannot find/);
  });
});

describe("pending record parse", () => {
  it("round-trips public and private records, keeping announcement data", () => {
    expect(parsePending(JSON.stringify(pub))).toEqual(pub);
    const parsed = parsePending(JSON.stringify(priv));
    expect(parsed?.stealthAddress).toBe(STEALTH);
    expect(parsed?.ephemeralPubKey).toBe(PUBKEY);
    expect(parsed?.viewTag).toBe(7);
  });
  it("rejects malformed records instead of resuming garbage", () => {
    expect(parsePending(null)).toBeNull();
    expect(parsePending("not json")).toBeNull();
    expect(parsePending(JSON.stringify({ ...pub, v: 2 }))).toBeNull();
    expect(parsePending(JSON.stringify({ ...pub, txHash: "0x1234" }))).toBeNull();
    expect(parsePending(JSON.stringify({ ...pub, amount: "0" }))).toBeNull();
    expect(parsePending(JSON.stringify({ ...priv, viewTag: 256 }))).toBeNull();
    expect(parsePending(JSON.stringify({ ...priv, ephemeralPubKey: undefined }))).toBeNull();
    expect(parsePending(JSON.stringify({ ...priv, stealthAddress: undefined }))).toBeNull();
  });
});

describe("pending storage", () => {
  it("saves, loads, and clears only the matching transaction", () => {
    const storage = fakeStorage();
    savePending(storage, priv);
    expect(loadPending(storage)).toEqual(priv);
    clearPending(storage, ANNOUNCE_HASH);
    expect(loadPending(storage)).toEqual(priv);
    clearPending(storage, HASH.toUpperCase().replace("0X", "0x"));
    expect(loadPending(storage)).toBeNull();
  });
  it("guards only the link the pending payment belongs to", () => {
    expect(pendingForLink(priv, "link-1")).toEqual(priv);
    expect(pendingForLink(priv, "other-link")).toBeNull();
    expect(pendingForLink(null, "link-1")).toBeNull();
  });
  it("converts between pending record and receipt without losing retry data", () => {
    const receipt = pendingToReceipt({ ...priv, announceTxHash: ANNOUNCE_HASH as never });
    expect(receipt.txHash).toBe(HASH);
    expect(receipt.announceTxHash).toBe(ANNOUNCE_HASH);
    expect(receipt.ephemeralPubKey).toBe(PUBKEY);
    const back = receiptToPending(receipt);
    expect(back.linkId).toBe("link-1");
    expect(back.viewTag).toBe(7);
    expect(back.privateRecipient).toBe(true);
  });
});

describe("reconcile decisions", () => {
  it("unknown status waits and never guesses", () => {
    expect(reconcileDecision(pub, null)).toBe("wait");
    expect(reconcileDecision(priv, null)).toBe("wait");
  });
  it("reverted payment clears the guard so paying again is allowed", () => {
    expect(reconcileDecision(pub, "reverted")).toBe("clear-reverted");
    expect(reconcileDecision(priv, "reverted")).toBe("clear-reverted");
  });
  it("successful public payment finishes", () => {
    expect(reconcileDecision(pub, "success")).toBe("finish");
  });
  it("successful private payment still owes its announcement", () => {
    expect(reconcileDecision(priv, "success")).toBe("announce");
  });
  it("sent announcement is checked, then finishes or retries", () => {
    const sent = { ...priv, announceTxHash: ANNOUNCE_HASH as never };
    expect(reconcileDecision(sent, "success", null)).toBe("check-announce");
    expect(reconcileDecision(sent, "success", "success")).toBe("finish");
    expect(reconcileDecision(sent, "success", "reverted")).toBe("announce");
  });
});

describe("dashboard paid totals", () => {
  const receipt = (amount: string, paidAt: number): Receipt => ({
    v: 1, linkId: "l", amount, asset: "ETH", txHash: HASH as never,
    privateRecipient: false, paidAt, chainId: 763373,
  });
  it("sums payer receipts for the month only, ignoring bad amounts", () => {
    const now = new Date(2026, 11, 26);
    const receipts = [
      receipt("0.001", new Date(2026, 11, 1).getTime()),
      receipt("0.002", new Date(2026, 11, 26).getTime()),
      receipt("5", new Date(2026, 10, 30).getTime()),
      receipt("5", new Date(2025, 11, 26).getTime()),
      receipt("oops", new Date(2026, 11, 26).getTime()),
    ];
    expect(totalPaidInMonth(receipts, now)).toBeCloseTo(0.003);
    expect(totalPaidInMonth([], now)).toBe(0);
  });
  it("labels say paid, never received", () => {
    expect(PAID_LABEL).toBe("Paid");
    expect(RECENT_RECEIPTS_LABEL).toBe("Recent receipts");
    expect(`${PAID_LABEL} ${RECENT_RECEIPTS_LABEL}`).not.toMatch(/received/i);
  });
});
