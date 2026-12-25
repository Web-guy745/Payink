import { NextResponse } from "next/server";
import { isExpired, isShortId } from "../../../../lib/shortlink";
import { getLink, storageAvailable } from "../../../../lib/store";
import { clientKey, rateLimited } from "../../../../lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/links/<id> -> the encrypted record. Decryption happens in the
// payer's browser with the key from the URL fragment.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isShortId(id)) return NextResponse.json({ error: "Invalid link." }, { status: 400 });
  if (rateLimited(`read:${clientKey(req)}`, 300, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  }
  if (!storageAvailable()) {
    return NextResponse.json({ error: "Short links are not configured on this deployment." }, { status: 503 });
  }
  try {
    const record = await getLink(id);
    if (!record) return NextResponse.json({ error: "This link does not exist." }, { status: 404 });
    if (isExpired(record.expiresAt)) {
      return NextResponse.json({ error: "This link has expired." }, { status: 410 });
    }
    return NextResponse.json(
      { record },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not load the link. Try again." }, { status: 502 });
  }
}
