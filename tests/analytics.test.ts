import { describe, expect, it } from "vitest";
import {
  amountBucket, errorCategory, eventPathname, expiryBucket,
  parseEventPathname, summarizeAnalytics, validateAnalyticsInput,
  type StoredAnalyticsEvent,
} from "../lib/analytics";

const base = { event: "page_view", route: "dashboard", device: "mobile", anonId: "abc123abc123abc123" };

describe("analytics validation", () => {
  it("accepts aggregate-only events", () => {
    expect(validateAnalyticsInput(base)).toBeNull();
    expect(validateAnalyticsInput({
      event: "link_created", route: "create", mode: "private", asset: "ETH",
      amountBucket: "0.001-0.01", expiryBucket: "7d", device: "desktop",
      anonId: "abc123abc123abc123",
    })).toBeNull();
  });

  it("rejects memos, recipients, keys, wallets and free-form fields", () => {
    for (const extra of [
      { memo: "rent" },
      { recipient: "0x0000000000000000000000000000000000000000" },
      { key: "secret" },
      { wallet: "0x0000000000000000000000000000000000000000" },
      { amount: "0.01" },
      { ip: "203.0.113.1" },
    ]) {
      expect(validateAnalyticsInput({ ...base, ...extra })).toMatch(/Unsupported/);
    }
  });

  it("requires a tx hash only for verified events", () => {
    expect(validateAnalyticsInput({ ...base, event: "payment_confirmed" })).toMatch(/transaction hash/);
    expect(validateAnalyticsInput({
      ...base, event: "payment_confirmed", txHash: `0x${"a".repeat(64)}`,
    })).toBeNull();
    expect(validateAnalyticsInput({ ...base, txHash: `0x${"a".repeat(64)}` })).toMatch(/not accepted/);
  });

  it("buckets amounts, expiry and errors coarsely", () => {
    expect(amountBucket("0.0005")).toBe("lt-0.001");
    expect(amountBucket("0.001")).toBe("0.001-0.01");
    expect(amountBucket("2")).toBe("gte-1");
    expect(expiryBucket(null)).toBe("never");
    expect(expiryBucket(7)).toBe("7d");
    expect(errorCategory("User rejected the request")).toBe("rejected");
    expect(errorCategory("announcement reverted")).toBe("announcement");
  });
});

describe("analytics storage encoding and summary", () => {
  const now = Date.UTC(2026, 11, 26, 12);
  const event = (partial: Partial<StoredAnalyticsEvent>): StoredAnalyticsEvent => ({
    event: "page_view", route: "dashboard", mode: "none", asset: "none",
    amountBucket: "none", expiryBucket: "none", errorCategory: "none",
    device: "mobile", visitor: "0123456789abcdef",
    day: "2026-12-26", at: now, ...partial,
  });

  it("round-trips pathname dimensions without identifiers", () => {
    const e = event({ event: "link_created", route: "create", mode: "private", asset: "ETH", amountBucket: "0.001-0.01", expiryBucket: "never" });
    const parsed = parseEventPathname(eventPathname(e, "abc123"));
    expect(parsed).toEqual(e);
    expect(eventPathname(e, "abc123")).not.toMatch(/memo|recipient|0x[0-9a-f]{40}/i);
  });

  it("summarizes funnel, uniques and drops expired events", () => {
    const summary = summarizeAnalytics([
      event({}),
      event({ event: "link_created", route: "create", mode: "private", visitor: "aaaaaaaaaaaaaaaa" }),
      event({ event: "payment_confirmed", route: "pay", mode: "private", visitor: "aaaaaaaaaaaaaaaa" }),
      event({ event: "payment_failed", route: "pay", errorCategory: "rejected" }),
      event({ at: now - 91 * 86_400_000, day: "2026-09-26" }),
    ], now);
    expect(summary.totalEvents).toBe(4);
    expect(summary.approxUniqueTesters).toBe(2);
    expect(summary.byEvent.payment_confirmed).toBe(1);
    expect(summary.byError.rejected).toBe(1);
    expect(summary.funnel.find((f) => f.step === "Links created")?.count).toBe(1);
    expect(summary.byDay).toHaveLength(14);
  });
});
