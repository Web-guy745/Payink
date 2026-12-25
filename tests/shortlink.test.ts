import { describe, it, expect } from "vitest";
import {
  decryptLink, encryptLink, expiryFromDays, expiryLabel, generateShortId,
  isExpired, isShortId, keyFromHash, shortLinkUrl,
} from "../lib/shortlink";
import { validateStoredRecord } from "../lib/store";
import { friendlyWalletError } from "../lib/errors";
import type { PaymentLink } from "../lib/payink";

const link: PaymentLink = {
  v: 1, id: "Ab3dEf7hJk", amount: "0.01", asset: "ETH", memo: "Invoice #42 — café",
  recipient: "0x1111111111111111111111111111111111111111", createdAt: 1, expiresAt: null,
};

describe("short ids", () => {
  it("generates 10-char unambiguous ids", () => {
    for (let i = 0; i < 200; i++) {
      const id = generateShortId();
      expect(id).toHaveLength(10);
      expect(isShortId(id)).toBe(true);
      expect(id).not.toMatch(/[0OIl]/);
    }
  });
  it("rejects malformed ids", () => {
    expect(isShortId("short")).toBe(false);
    expect(isShortId("Ab3dEf7hJkX")).toBe(false);
    expect(isShortId("../../etc")).toBe(false);
    expect(isShortId("Ab3dEf7hJ0")).toBe(false);
  });
});

describe("encrypted payload", () => {
  it("round-trips and keeps plaintext out of the stored record", async () => {
    const { record, key } = await encryptLink(link.id, link);
    const stored = JSON.stringify(record);
    expect(stored).not.toContain("Invoice");
    expect(stored).not.toContain("1111111111111111111111111111111111111111");
    expect(stored).not.toContain("0.01");
    const back = await decryptLink(link.id, { ...record, createdAt: 1 }, key);
    expect(back).toEqual(link);
  });
  it("produces a short URL with the key only in the fragment", async () => {
    const { key } = await encryptLink(link.id, link);
    const url = shortLinkUrl("https://payink.vercel.app", link.id, key);
    expect(url).toBe(`https://payink.vercel.app/p/${link.id}#k=${key}`);
    expect(url.length).toBeLessThan(70);
    expect(keyFromHash(new URL(url).hash)).toBe(key);
  });
  it("wrong key, tampered ciphertext and swapped id all fail", async () => {
    const { record, key } = await encryptLink(link.id, link);
    const full = { ...record, createdAt: 1 };
    const other = await encryptLink(link.id, link);
    await expect(decryptLink(link.id, full, other.key)).rejects.toThrow();
    const tampered = { ...full, data: (full.data[0] === "A" ? "B" : "A") + full.data.slice(1) };
    await expect(decryptLink(link.id, tampered, key)).rejects.toThrow();
    await expect(decryptLink("Zz9Yy8Xx7W", full, key)).rejects.toThrow();
    await expect(decryptLink(link.id, full, "tooshort")).rejects.toThrow(/incomplete/);
  });
  it("each encryption uses a fresh key and IV", async () => {
    const a = await encryptLink(link.id, link);
    const b = await encryptLink(link.id, link);
    expect(a.key).not.toBe(b.key);
    expect(a.record.iv).not.toBe(b.record.iv);
    expect(a.record.data).not.toBe(b.record.data);
  });
});

describe("expiry", () => {
  it("computes and labels expiry", () => {
    const now = 1_700_000_000_000;
    expect(expiryFromDays(null, now)).toBeNull();
    expect(expiryFromDays(7, now)).toBe(now + 7 * 86_400_000);
    expect(isExpired(now - 1, now)).toBe(true);
    expect(isExpired(null, now)).toBe(false);
    expect(expiryLabel(now + 3_600_000, now)).toMatch(/1 hour/);
    expect(expiryLabel(now - 1, now)).toBe("Expired");
    expect(expiryLabel(null, now)).toBeNull();
  });
});

describe("stored record validation (server)", () => {
  it("accepts a real encrypted record", async () => {
    const { record } = await encryptLink(link.id, link);
    expect(validateStoredRecord(record)).toBeNull();
  });
  it("rejects junk, oversized data and bad expiry", () => {
    expect(validateStoredRecord(null)).toMatch(/Missing/);
    expect(validateStoredRecord({ v: 2, iv: "a".repeat(16), data: "a".repeat(64) })).toMatch(/version/);
    expect(validateStoredRecord({ v: 1, iv: "short", data: "a".repeat(64) })).toMatch(/Invalid/);
    expect(validateStoredRecord({ v: 1, iv: "a".repeat(16), data: "a".repeat(5000) })).toMatch(/Invalid/);
    expect(validateStoredRecord({ v: 1, iv: "a".repeat(16), data: "a".repeat(64), expiresAt: Date.now() - 1 })).toMatch(/future/);
    expect(validateStoredRecord({ v: 1, iv: "a".repeat(16), data: "a".repeat(64), expiresAt: Date.now() + 400 * 86_400_000 })).toMatch(/too far/);
  });
});

describe("wallet error mapping", () => {
  it("maps common provider errors to next steps", () => {
    expect(friendlyWalletError({ code: 4001, message: "User rejected" }).kind).toBe("rejected");
    expect(friendlyWalletError(new Error("insufficient funds for gas * price + value")).kind).toBe("insufficient");
    expect(friendlyWalletError({ code: -32002, message: "already pending" }).kind).toBe("pending");
    expect(friendlyWalletError(new Error("Failed to fetch")).kind).toBe("network");
    expect(friendlyWalletError(new Error("x".repeat(500))).message.length).toBeLessThanOrEqual(60);
  });
});
