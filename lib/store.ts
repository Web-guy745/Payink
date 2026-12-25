// Server-side storage for encrypted short-link records. SERVER ONLY —
// never import this from a client component.
//
// Production: private Vercel Blob store (BLOB_READ_WRITE_TOKEN is injected
// when the store is linked to the project). Records are ciphertext only.
// Local development without a token: filesystem store under .data/ so the
// full short-link flow can be tested on localhost.
// Production without a token: storage reports unavailable and the client
// falls back to a legacy self-contained fragment link instead of failing.
import type { StoredLink } from "./shortlink";

export type StoreResult = "stored" | "exists" | "unavailable";

const MAX_RECORD_BYTES = 8192;

function blobToken(): string | null {
  return process.env.BLOB_READ_WRITE_TOKEN || null;
}

function useFilesystem(): boolean {
  if (blobToken()) return false;
  // Local dev by default; PAYINK_LOCAL_STORE=1 opts in for self-hosted
  // production on a real disk (never set this on serverless).
  return process.env.NODE_ENV !== "production" || process.env.PAYINK_LOCAL_STORE === "1";
}

export function storageAvailable(): boolean {
  return Boolean(blobToken()) || useFilesystem();
}

function pathname(id: string): string {
  return `links/${id}.json`;
}

export async function putLink(id: string, record: StoredLink): Promise<StoreResult> {
  const body = JSON.stringify(record);
  if (body.length > MAX_RECORD_BYTES) return "unavailable";

  if (blobToken()) {
    const { put } = await import("@vercel/blob");
    try {
      const ttlDays = record.expiresAt
        ? Math.min(730, Math.max(1, Math.ceil((record.expiresAt - Date.now()) / 86_400_000)))
        : undefined;
      await put(pathname(id), body, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: false, // id collision -> error, caller retries a new id
        contentType: "application/json",
        cacheControlMaxAge: 60,
        ...(ttlDays ? { ttlDays } : {}),
      });
      return "stored";
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/already exists|overwrite/i.test(msg)) return "exists";
      throw e;
    }
  }

  if (useFilesystem()) {
    const { mkdir, writeFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const dir = path.join(process.cwd(), ".data", "links");
    await mkdir(dir, { recursive: true });
    try {
      await writeFile(path.join(dir, `${id}.json`), body, { flag: "wx" });
      return "stored";
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code === "EEXIST") return "exists";
      throw e;
    }
  }

  return "unavailable";
}

export async function getLink(id: string): Promise<StoredLink | null> {
  if (blobToken()) {
    const { get } = await import("@vercel/blob");
    const result = await get(pathname(id), { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await new Response(result.stream).text();
    return parseRecord(text);
  }

  if (useFilesystem()) {
    const { readFile } = await import("node:fs/promises");
    const path = await import("node:path");
    try {
      const text = await readFile(path.join(process.cwd(), ".data", "links", `${id}.json`), "utf8");
      return parseRecord(text);
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null;
      throw e;
    }
  }

  return null;
}

function parseRecord(text: string): StoredLink | null {
  try {
    const r = JSON.parse(text) as StoredLink;
    if (r.v !== 1 || typeof r.iv !== "string" || typeof r.data !== "string") return null;
    return r;
  } catch {
    return null;
  }
}

/** Validate an untrusted record posted by a client. Returns an error
 *  message, or null when the shape is acceptable to store. */
export function validateStoredRecord(input: unknown, now = Date.now()): string | null {
  if (!input || typeof input !== "object") return "Missing link data.";
  const r = input as Record<string, unknown>;
  if (r.v !== 1) return "Unsupported link version.";
  if (typeof r.iv !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(r.iv)) return "Invalid link data.";
  if (typeof r.data !== "string" || r.data.length < 32 || r.data.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(r.data)) {
    return "Invalid link data.";
  }
  if (r.expiresAt !== null && r.expiresAt !== undefined) {
    if (typeof r.expiresAt !== "number" || !Number.isFinite(r.expiresAt)) return "Invalid expiry.";
    if (r.expiresAt <= now) return "Expiry must be in the future.";
    if (r.expiresAt > now + 366 * 24 * 60 * 60 * 1000) return "Expiry is too far ahead (max 1 year).";
  }
  return null;
}
