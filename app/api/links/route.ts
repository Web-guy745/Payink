import { NextResponse } from "next/server";
import { isShortId, type StoredLink } from "../../../lib/shortlink";
import { putLink, storageAvailable, validateStoredRecord } from "../../../lib/store";
import { clientKey, rateLimited } from "../../../lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/links  { id, record: { v, iv, data, expiresAt } }
// The record is client-side ciphertext; the server cannot read the payment
// details and never receives the decryption key (it stays in the URL
// fragment). The client picks the id so the ciphertext can be bound to it;
// a collision returns 409 and the client retries with a fresh id.
export async function POST(req: Request) {
  if (rateLimited(`create:${clientKey(req)}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many links created. Try again later." }, { status: 429 });
  }
  if (!storageAvailable()) {
    return NextResponse.json({ error: "Short links are not configured on this deployment." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const { id, record } = (body ?? {}) as { id?: unknown; record?: unknown };
  if (typeof id !== "string" || !isShortId(id)) {
    return NextResponse.json({ error: "Invalid link id." }, { status: 400 });
  }
  const invalid = validateStoredRecord(record);
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

  const r = record as Omit<StoredLink, "createdAt">;
  try {
    const result = await putLink(id, { ...r, expiresAt: r.expiresAt ?? null, createdAt: Date.now() });
    if (result === "exists") return NextResponse.json({ error: "Link id taken." }, { status: 409 });
    if (result === "unavailable") {
      return NextResponse.json({ error: "Short links are not configured on this deployment." }, { status: 503 });
    }
    return NextResponse.json({ id }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not store the link. Try again." }, { status: 502 });
  }
}
