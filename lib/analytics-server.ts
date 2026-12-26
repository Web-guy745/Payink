// Server-only analytics storage, admin auth, and on-chain verification.
// Storage reuses the existing private Vercel Blob store: one tiny object per
// event, dimensions encoded in the pathname, 90-day TTL. Local dev uses
// .data/analytics. No database provisioning, no IP or wallet stored.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createPublicClient, http, parseAbiItem, type Hex } from "viem";
import {
  ANALYTICS_RETENTION_DAYS, dayKey, eventPathname, isWithinRetention,
  parseEventPathname, type AnalyticsInput, type StoredAnalyticsEvent,
} from "./analytics";
import { ERC5564_ANNOUNCER, INK_SEPOLIA } from "./payink";

function blobToken(): string | null {
  return process.env.BLOB_READ_WRITE_TOKEN || null;
}
function useFilesystem(): boolean {
  if (blobToken()) return false;
  return process.env.NODE_ENV !== "production" || process.env.PAYINK_LOCAL_STORE === "1";
}
export function analyticsStorageAvailable(): boolean {
  return Boolean(blobToken()) || useFilesystem();
}

function salt(): string {
  // Dedicated salt when configured; otherwise derive from the Blob token,
  // which is already a server-only secret for this project.
  return process.env.PAYINK_ANALYTICS_SALT || blobToken() || "payink-local-dev-salt";
}

export function visitorHash(anonId: string): string {
  return createHmac("sha256", salt()).update(`visitor:${anonId}`).digest("hex").slice(0, 16);
}

function txDigest(kind: string, txHash: string): string {
  return createHmac("sha256", salt()).update(`${kind}:${txHash.toLowerCase()}`).digest("hex");
}

async function putObject(pathname: string, body: string, allowOverwrite = false): Promise<"stored" | "exists" | "unavailable"> {
  if (blobToken()) {
    const { put } = await import("@vercel/blob");
    try {
      await put(pathname, body, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite,
        contentType: "application/json",
        cacheControlMaxAge: 60,
        ttlDays: ANALYTICS_RETENTION_DAYS,
      });
      return "stored";
    } catch (e) {
      if (/already exists|overwrite/i.test(e instanceof Error ? e.message : "")) return "exists";
      throw e;
    }
  }
  if (useFilesystem()) {
    const { mkdir, writeFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const file = path.join(process.cwd(), ".data", pathname);
    await mkdir(path.dirname(file), { recursive: true });
    try {
      await writeFile(file, body, { flag: allowOverwrite ? "w" : "wx" });
      return "stored";
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code === "EEXIST") return "exists";
      throw e;
    }
  }
  return "unavailable";
}

/** Record one validated event. Verified payment/announcement events are
 *  deduplicated by a salted transaction digest; the hash itself is not kept. */
export async function recordAnalyticsEvent(
  input: AnalyticsInput,
  now = Date.now(),
): Promise<"stored" | "duplicate" | "unavailable"> {
  if (!analyticsStorageAvailable()) return "unavailable";
  if (input.txHash) {
    const dedupe = await putObject(
      `analytics-dedupe/v1/${input.event}/${txDigest(input.event, input.txHash)}.json`,
      "{}",
    );
    if (dedupe === "exists") return "duplicate";
    if (dedupe === "unavailable") return "unavailable";
  }
  const event: StoredAnalyticsEvent = {
    event: input.event,
    route: input.route ?? "none",
    mode: input.mode ?? "none",
    asset: input.asset ?? "none",
    amountBucket: input.amountBucket ?? "none",
    expiryBucket: input.expiryBucket ?? "none",
    errorCategory: input.errorCategory ?? "none",
    device: input.device,
    visitor: visitorHash(input.anonId),
    day: dayKey(now),
    at: now,
  };
  const unique = randomBytes(6).toString("hex");
  const result = await putObject(eventPathname(event, unique), "{}");
  return result === "stored" ? "stored" : result === "exists" ? "duplicate" : "unavailable";
}

export async function listAnalyticsEvents(limit = 10_000): Promise<{ events: StoredAnalyticsEvent[]; truncated: boolean }> {
  const now = Date.now();
  const pathnames: string[] = [];
  let truncated = false;
  if (blobToken()) {
    const { list } = await import("@vercel/blob");
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: "analytics/v1/", limit: 1000, cursor });
      for (const blob of page.blobs) pathnames.push(blob.pathname);
      cursor = page.hasMore ? page.cursor : undefined;
      if (pathnames.length >= limit) { truncated = Boolean(cursor) || pathnames.length > limit; break; }
    } while (cursor);
  } else if (useFilesystem()) {
    const { readdir } = await import("node:fs/promises");
    const path = await import("node:path");
    const root = path.join(process.cwd(), ".data", "analytics", "v1");
    try {
      for (const day of await readdir(root)) {
        for (const file of await readdir(path.join(root, day))) {
          pathnames.push(`analytics/v1/${day}/${file}`);
        }
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code !== "ENOENT") throw e;
    }
  }
  const events = pathnames
    .slice(0, limit)
    .map(parseEventPathname)
    .filter((e): e is StoredAnalyticsEvent => Boolean(e) && isWithinRetention(e!.at, now));
  return { events, truncated };
}

// ---- on-chain verification (Ink Sepolia, read-only) ----

const chain = createPublicClient({ chain: INK_SEPOLIA as never, transport: http(INK_SEPOLIA.rpcUrls.default.http[0]) });
const announcementEvent = parseAbiItem(
  "event Announcement(uint256 indexed schemeId, address indexed stealthAddress, address indexed caller, bytes ephemeralPubKey, bytes metadata)",
);

/** A payment counts only when its transaction succeeded on Ink Sepolia and
 *  actually moved value (native transfer or an ERC-20 Transfer log). The
 *  sender/recipient/amount are inspected transiently and never stored. */
export async function verifyPaymentTx(txHash: Hex): Promise<boolean> {
  try {
    const [tx, receipt] = await Promise.all([
      chain.getTransaction({ hash: txHash }),
      chain.getTransactionReceipt({ hash: txHash }),
    ]);
    if (receipt.status !== "success") return false;
    if (tx.value > 0n) return true;
    const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
    return receipt.logs.some((log) => log.topics[0] === transferTopic);
  } catch {
    return false;
  }
}

export async function verifyAnnouncementTx(txHash: Hex): Promise<boolean> {
  try {
    const receipt = await chain.getTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") return false;
    return receipt.logs.some(
      (log) => log.address.toLowerCase() === ERC5564_ANNOUNCER.toLowerCase(),
    );
  } catch {
    return false;
  }
}

/** Count ERC-5564 announcements directly from the chain (recent window), so
 *  private payments are visible even if a payer's browser never reported.
 *  Returns null when the RPC cannot answer; caller falls back to events. */
export async function countChainAnnouncements(windowBlocks = 250_000n): Promise<number | null> {
  try {
    const head = await chain.getBlockNumber();
    const from = head > windowBlocks ? head - windowBlocks : 0n;
    let count = 0;
    const chunk = 10_000n;
    for (let start = from; start <= head; start += chunk) {
      const end = start + chunk - 1n > head ? head : start + chunk - 1n;
      const logs = await chain.getLogs({
        address: ERC5564_ANNOUNCER,
        event: announcementEvent,
        args: { schemeId: 1n },
        fromBlock: start,
        toBlock: end,
      });
      count += logs.length;
    }
    return count;
  } catch {
    return null;
  }
}

// ---- admin auth ----
// Password lives only in the PAYINK_ADMIN_PASSWORD environment variable
// (set in Vercel, revealed by the project owner there). Sessions are
// HMAC-signed, httpOnly, SameSite=Strict cookies. No default password.

export const ADMIN_COOKIE = "payink-admin";
const SESSION_MS = 12 * 60 * 60 * 1000;

export function adminConfigured(): boolean {
  return Boolean(process.env.PAYINK_ADMIN_PASSWORD);
}

function digest(value: string): Buffer {
  return createHmac("sha256", salt()).update(value).digest();
}

export function checkAdminPassword(candidate: string): boolean {
  const expected = process.env.PAYINK_ADMIN_PASSWORD;
  if (!expected || !candidate) return false;
  return timingSafeEqual(digest(`admin:${candidate}`), digest(`admin:${expected}`));
}

export function createAdminSession(now = Date.now()): string {
  const expires = now + SESSION_MS;
  const signature = createHmac("sha256", salt())
    .update(`session:${expires}:${process.env.PAYINK_ADMIN_PASSWORD || ""}`)
    .digest("hex");
  return `${expires}.${signature}`;
}

export function verifyAdminSession(value: string | undefined, now = Date.now()): boolean {
  if (!value || !adminConfigured()) return false;
  const [expiresRaw, signature] = value.split(".");
  const expires = Number(expiresRaw);
  if (!Number.isFinite(expires) || expires < now || !signature) return false;
  const expected = createHmac("sha256", salt())
    .update(`session:${expires}:${process.env.PAYINK_ADMIN_PASSWORD || ""}`)
    .digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
