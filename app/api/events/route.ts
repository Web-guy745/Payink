import { NextResponse } from "next/server";
import type { Hex } from "viem";
import { validateAnalyticsInput, type AnalyticsInput } from "../../../lib/analytics";
import {
  analyticsStorageAvailable, recordAnalyticsEvent,
  verifyAnnouncementTx, verifyPaymentTx,
} from "../../../lib/analytics-server";
import { clientKey, rateLimited } from "../../../lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/events — aggregate testnet analytics only. Strict allowlist:
// no memo, recipient, key, wallet, exact amount, or free-form field is
// accepted. The IP is used transiently for rate limiting and never stored.
// Payment/announcement events count only after on-chain verification.
export async function POST(req: Request) {
  if (rateLimited(`events:${clientKey(req)}`, 240, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many events." }, { status: 429 });
  }
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return NextResponse.json({ error: "Cross-origin events are not accepted." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
    }
  }
  if (!analyticsStorageAvailable()) {
    return NextResponse.json({ error: "Analytics storage is not configured." }, { status: 503 });
  }
  const text = await req.text();
  if (text.length > 1024) return NextResponse.json({ error: "Event too large." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  }
  const invalid = validateAnalyticsInput(body);
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
  const input = body as AnalyticsInput;

  if (input.event === "payment_confirmed" && !(await verifyPaymentTx(input.txHash as Hex))) {
    return NextResponse.json({ error: "Payment could not be verified on Ink Sepolia." }, { status: 422 });
  }
  if (input.event === "announcement_confirmed" && !(await verifyAnnouncementTx(input.txHash as Hex))) {
    return NextResponse.json({ error: "Announcement could not be verified on Ink Sepolia." }, { status: 422 });
  }

  try {
    const result = await recordAnalyticsEvent(input);
    if (result === "unavailable") {
      return NextResponse.json({ error: "Analytics storage is not configured." }, { status: 503 });
    }
    return NextResponse.json(
      { ok: true, duplicate: result === "duplicate" },
      { status: result === "duplicate" ? 200 : 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not record event." }, { status: 502 });
  }
}
