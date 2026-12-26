// Privacy-preserving testnet analytics: shared event vocabulary and pure
// validation/aggregation logic. Events are aggregate product signals only.
// They never carry a memo, recipient, stealth address, decryption key, IP
// address, wallet address, exact amount, or free-form text.

export const ANALYTICS_RETENTION_DAYS = 90;

export const ANALYTICS_EVENTS = [
  "page_view",
  "link_created",
  "link_opened",
  "wallet_connected",
  "payment_started",
  "payment_confirmed",
  "payment_failed",
  "announcement_confirmed",
] as const;
export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

export const ANALYTICS_ROUTES = ["landing", "dashboard", "create", "pay", "receipt"] as const;
export type AnalyticsRoute = (typeof ANALYTICS_ROUTES)[number];

export const ANALYTICS_MODES = ["public", "private", "none"] as const;
export type AnalyticsMode = (typeof ANALYTICS_MODES)[number];

export const ANALYTICS_ASSETS = ["ETH", "TOKEN", "none"] as const;
export type AnalyticsAsset = (typeof ANALYTICS_ASSETS)[number];

export const AMOUNT_BUCKETS = ["lt-0.001", "0.001-0.01", "0.01-0.1", "0.1-1", "gte-1", "none"] as const;
export type AmountBucket = (typeof AMOUNT_BUCKETS)[number];

export const EXPIRY_BUCKETS = ["never", "1d", "7d", "30d", "other", "none"] as const;
export type ExpiryBucket = (typeof EXPIRY_BUCKETS)[number];

export const ERROR_CATEGORIES = [
  "rejected",
  "insufficient",
  "wrong_network",
  "reverted",
  "announcement",
  "rpc",
  "other",
  "none",
] as const;
export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

export const DEVICE_CLASSES = ["mobile", "desktop"] as const;
export type DeviceClass = (typeof DEVICE_CLASSES)[number];

/** What the browser may send. txHash is used server-side for verification and
 *  deduplication only; it is never stored or shown in the dashboard. */
export type AnalyticsInput = {
  event: AnalyticsEventName;
  route?: AnalyticsRoute;
  mode?: AnalyticsMode;
  asset?: AnalyticsAsset;
  amountBucket?: AmountBucket;
  expiryBucket?: ExpiryBucket;
  errorCategory?: ErrorCategory;
  device: DeviceClass;
  anonId: string;
  txHash?: string;
};

/** What is persisted: coarse dimensions plus a salted, truncated visitor
 *  hash that rotates monthly on the client. No identifiers beyond that. */
export type StoredAnalyticsEvent = {
  event: AnalyticsEventName;
  route: AnalyticsRoute | "none";
  mode: AnalyticsMode;
  asset: AnalyticsAsset;
  amountBucket: AmountBucket;
  expiryBucket: ExpiryBucket;
  errorCategory: ErrorCategory;
  device: DeviceClass;
  visitor: string; // 16 hex chars, salted HMAC prefix
  day: string; // YYYY-MM-DD (UTC)
  at: number;
};

const oneOf = <T extends readonly string[]>(values: T, value: unknown): value is T[number] =>
  typeof value === "string" && (values as readonly string[]).includes(value);

const ALLOWED_KEYS = new Set([
  "event", "route", "mode", "asset", "amountBucket", "expiryBucket",
  "errorCategory", "device", "anonId", "txHash",
]);

/** Strict allowlist validation. Returns an error message or null. Any extra
 *  key (memo, recipient, address, key, ...) rejects the whole event. */
export function validateAnalyticsInput(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Invalid event.";
  const r = input as Record<string, unknown>;
  for (const key of Object.keys(r)) {
    if (!ALLOWED_KEYS.has(key)) return "Unsupported analytics field.";
  }
  if (!oneOf(ANALYTICS_EVENTS, r.event)) return "Unknown event.";
  if (r.route !== undefined && !oneOf(ANALYTICS_ROUTES, r.route)) return "Unknown route.";
  if (r.mode !== undefined && !oneOf(ANALYTICS_MODES, r.mode)) return "Unknown mode.";
  if (r.asset !== undefined && !oneOf(ANALYTICS_ASSETS, r.asset)) return "Unknown asset.";
  if (r.amountBucket !== undefined && !oneOf(AMOUNT_BUCKETS, r.amountBucket)) return "Unknown amount bucket.";
  if (r.expiryBucket !== undefined && !oneOf(EXPIRY_BUCKETS, r.expiryBucket)) return "Unknown expiry bucket.";
  if (r.errorCategory !== undefined && !oneOf(ERROR_CATEGORIES, r.errorCategory)) return "Unknown error category.";
  if (!oneOf(DEVICE_CLASSES, r.device)) return "Unknown device class.";
  if (typeof r.anonId !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(r.anonId)) return "Invalid anonymous id.";
  const needsTx = r.event === "payment_confirmed" || r.event === "announcement_confirmed";
  if (needsTx && (typeof r.txHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(r.txHash))) {
    return "A transaction hash is required for verification.";
  }
  if (!needsTx && r.txHash !== undefined) return "Transaction hash is not accepted for this event.";
  return null;
}

export function amountBucket(amount: string | number): AmountBucket {
  const n = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(n) || n <= 0) return "none";
  if (n < 0.001) return "lt-0.001";
  if (n < 0.01) return "0.001-0.01";
  if (n < 0.1) return "0.01-0.1";
  if (n < 1) return "0.1-1";
  return "gte-1";
}

export function expiryBucket(days: number | null | undefined): ExpiryBucket {
  if (days === null || days === undefined) return "never";
  if (days === 1) return "1d";
  if (days === 7) return "7d";
  if (days === 30) return "30d";
  return "other";
}

export function errorCategory(message: string): ErrorCategory {
  const m = message.toLowerCase();
  if (/reject|denied|cancel/.test(m)) return "rejected";
  if (/insufficient|balance|gas/.test(m)) return "insufficient";
  if (/chain|network/.test(m)) return "wrong_network";
  if (/announcement/.test(m)) return "announcement";
  if (/revert/.test(m)) return "reverted";
  if (/rpc|timeout|fetch|connection|network error/.test(m)) return "rpc";
  return "other";
}

export function dayKey(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

export function isWithinRetention(at: number, now = Date.now()): boolean {
  return at >= now - ANALYTICS_RETENTION_DAYS * 86_400_000 && at <= now + 86_400_000;
}

/** Encode the coarse dimensions into the storage pathname so the admin
 *  dashboard can aggregate from a Blob list call without downloading every
 *  event body. Every segment is from a fixed vocabulary above. */
export function eventPathname(e: StoredAnalyticsEvent, unique: string): string {
  const dims = [e.event, e.route, e.mode, e.asset, e.amountBucket, e.expiryBucket, e.errorCategory, e.device, e.visitor]
    .join("__");
  return `analytics/v1/${e.day}/${e.at}-${dims}-${unique}.json`;
}

export function parseEventPathname(pathname: string): StoredAnalyticsEvent | null {
  const m = pathname.match(/^analytics\/v1\/(\d{4}-\d{2}-\d{2})\/(\d+)-(.+)-[A-Za-z0-9_-]+\.json$/);
  if (!m) return null;
  const parts = m[3].split("__");
  if (parts.length !== 9) return null;
  const [event, route, mode, asset, amount, expiry, error, device, visitor] = parts;
  if (!oneOf(ANALYTICS_EVENTS, event)) return null;
  if (route !== "none" && !oneOf(ANALYTICS_ROUTES, route)) return null;
  if (!oneOf(ANALYTICS_MODES, mode)) return null;
  if (!oneOf(ANALYTICS_ASSETS, asset)) return null;
  if (!oneOf(AMOUNT_BUCKETS, amount)) return null;
  if (!oneOf(EXPIRY_BUCKETS, expiry)) return null;
  if (!oneOf(ERROR_CATEGORIES, error)) return null;
  if (!oneOf(DEVICE_CLASSES, device)) return null;
  if (!/^[0-9a-f]{16}$/.test(visitor)) return null;
  const at = Number(m[2]);
  if (!Number.isFinite(at) || dayKey(at) !== m[1]) return null;
  return {
    event, route: route as StoredAnalyticsEvent["route"], mode, asset,
    amountBucket: amount, expiryBucket: expiry, errorCategory: error,
    device, visitor, day: m[1], at,
  };
}

export type AnalyticsSummary = {
  totalEvents: number;
  approxUniqueTesters: number;
  byEvent: Record<string, number>;
  byRoute: Record<string, number>;
  byMode: Record<string, number>;
  byDevice: Record<string, number>;
  byError: Record<string, number>;
  byAmountBucket: Record<string, number>;
  byDay: { day: string; events: number; linksCreated: number; paymentsConfirmed: number; announcements: number }[];
  funnel: { step: string; count: number; conversionFromPrevious: number | null }[];
};

function countBy<T extends string>(events: StoredAnalyticsEvent[], pick: (e: StoredAnalyticsEvent) => T): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) {
    const k = pick(e);
    if (k === "none") continue;
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

export function summarizeAnalytics(events: StoredAnalyticsEvent[], now = Date.now()): AnalyticsSummary {
  const kept = events.filter((e) => isWithinRetention(e.at, now)).sort((a, b) => a.at - b.at);
  const byEvent = countBy(kept, (e) => e.event);
  const days = new Map<string, AnalyticsSummary["byDay"][number]>();
  for (let i = 13; i >= 0; i--) {
    const day = dayKey(now - i * 86_400_000);
    days.set(day, { day, events: 0, linksCreated: 0, paymentsConfirmed: 0, announcements: 0 });
  }
  for (const e of kept) {
    const row = days.get(e.day);
    if (!row) continue;
    row.events += 1;
    if (e.event === "link_created") row.linksCreated += 1;
    if (e.event === "payment_confirmed") row.paymentsConfirmed += 1;
    if (e.event === "announcement_confirmed") row.announcements += 1;
  }
  const steps: [string, AnalyticsEventName][] = [
    ["Page views", "page_view"],
    ["Links created", "link_created"],
    ["Links opened", "link_opened"],
    ["Wallets connected", "wallet_connected"],
    ["Payments started", "payment_started"],
    ["Payments confirmed", "payment_confirmed"],
    ["Announcements confirmed", "announcement_confirmed"],
  ];
  let previous: number | null = null;
  const funnel = steps.map(([step, event]) => {
    const count = byEvent[event] || 0;
    const conversionFromPrevious = previous && previous > 0 ? Math.round((count / previous) * 1000) / 10 : null;
    previous = count;
    return { step, count, conversionFromPrevious };
  });
  return {
    totalEvents: kept.length,
    approxUniqueTesters: new Set(kept.map((e) => e.visitor)).size,
    byEvent,
    byRoute: countBy(kept, (e) => e.route),
    byMode: countBy(kept, (e) => e.mode),
    byDevice: countBy(kept, (e) => e.device),
    byError: countBy(kept.filter((e) => e.event === "payment_failed"), (e) => e.errorCategory),
    byAmountBucket: countBy(kept, (e) => e.amountBucket),
    byDay: [...days.values()],
    funnel,
  };
}
