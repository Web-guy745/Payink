"use client";
// Fire-and-forget aggregate analytics. The anonymous id rotates monthly and
// is salted/hashed server-side before storage; it is never tied to a wallet.
import type { AnalyticsInput } from "./analytics";

function anonId(): string {
  try {
    const month = new Date().toISOString().slice(0, 7);
    const key = `payink-analytics-${month}`;
    let id = localStorage.getItem(key);
    if (!id) {
      id = crypto.randomUUID().replace(/-/g, "");
      localStorage.setItem(key, id);
      // Drop previous months so the id cannot become a long-term profile.
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k?.startsWith("payink-analytics-") && k !== key) localStorage.removeItem(k);
      }
    }
    return id;
  } catch {
    return "unavailable-anon-id";
  }
}

export function trackAnalytics(input: Omit<AnalyticsInput, "anonId" | "device">): void {
  try {
    if (navigator.doNotTrack === "1") return;
    if (localStorage.getItem("payink-analytics-opt-out") === "1") return;
    const body = JSON.stringify({
      ...input,
      device: window.innerWidth < 840 ? "mobile" : "desktop",
      anonId: anonId(),
    });
    // keepalive lets the event survive the receipt redirect after payment.
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Analytics must never break a payment flow.
  }
}
