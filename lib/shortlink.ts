// Short payment links: /p/<id>#k=<key>
//
// The payment payload is encrypted in the browser with AES-GCM (128-bit key)
// before it is stored. The server only ever holds ciphertext
// plus expiry metadata; the decryption key lives in the URL fragment, which
// browsers never send to a server. Anyone holding the full link can read the
// payment details (it is a bearer link, same as the legacy fragment format),
// but a storage leak reveals nothing about amount, memo or recipient, and the
// GCM auth tag makes the stored payload tamper-evident. The link id is bound
// as additional authenticated data, so ciphertext cannot be swapped between
// ids.
import type { PaymentLink } from "./payink";

// Unambiguous alphabet (no 0/O/I/l). 10 chars ≈ 58 bits of entropy.
const ID_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export const SHORT_ID_LENGTH = 10;
export const SHORT_ID_RE = /^[1-9A-HJ-NP-Za-km-z]{10}$/;

export function generateShortId(random: (n: number) => Uint8Array = secureRandom): string {
  // Rejection sampling to avoid modulo bias.
  const out: string[] = [];
  while (out.length < SHORT_ID_LENGTH) {
    for (const byte of random(SHORT_ID_LENGTH * 2)) {
      if (byte >= 228) continue; // 228 = 57 * 4, largest multiple of 57 ≤ 256
      out.push(ID_ALPHABET[byte % ID_ALPHABET.length]);
      if (out.length === SHORT_ID_LENGTH) break;
    }
  }
  return out.join("");
}

function secureRandom(n: number): Uint8Array {
  const buf = new Uint8Array(n);
  globalThis.crypto.getRandomValues(buf);
  return buf;
}

export function isShortId(s: string): boolean {
  return SHORT_ID_RE.test(s);
}

// ---- base64url helpers (binary-safe, no btoa/escape hacks) ----
export function bytesToB64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlToBytes(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new Error("Invalid base64url data.");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export type StoredLink = {
  v: 1;
  iv: string; // base64url, 12 bytes
  data: string; // base64url AES-GCM ciphertext (includes auth tag)
  createdAt: number;
  expiresAt: number | null;
};

const AAD_PREFIX = "payink-link-v1:";

async function importKey(raw: Uint8Array): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

/** Encrypt a payment link for storage. Returns the record to POST and the
 *  fragment key that must only ever travel inside the shared URL. */
export async function encryptLink(
  id: string,
  link: PaymentLink,
): Promise<{ record: Omit<StoredLink, "createdAt">; key: string }> {
  // 128-bit key: plenty for a bearer link, keeps the URL short (22 chars).
  const rawKey = secureRandom(16);
  const iv = secureRandom(12);
  const plaintext = new TextEncoder().encode(JSON.stringify(link));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: new TextEncoder().encode(AAD_PREFIX + id) as BufferSource },
    await importKey(rawKey),
    plaintext as BufferSource,
  );
  return {
    record: {
      v: 1,
      iv: bytesToB64url(iv),
      data: bytesToB64url(new Uint8Array(ciphertext)),
      expiresAt: link.expiresAt ?? null,
    },
    key: bytesToB64url(rawKey),
  };
}

/** Decrypt a stored record with the fragment key. Throws on a wrong key,
 *  tampered ciphertext, or a record moved to a different id. */
export async function decryptLink(id: string, record: StoredLink, key: string): Promise<PaymentLink> {
  const rawKey = b64urlToBytes(key);
  if (rawKey.length !== 16) throw new Error("This link's key is incomplete. Copy the full link, including everything after #k=.");
  const plaintext = await globalThis.crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: b64urlToBytes(record.iv) as BufferSource,
      additionalData: new TextEncoder().encode(AAD_PREFIX + id) as BufferSource,
    },
    await importKey(rawKey),
    b64urlToBytes(record.data) as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as PaymentLink;
}

export function shortLinkUrl(origin: string, id: string, key: string): string {
  return `${origin}/p/${id}#k=${key}`;
}

/** Parse "#k=<key>" (also tolerates a bare key) from a location hash. */
export function keyFromHash(hash: string): string | null {
  const raw = hash.replace(/^#/, "");
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  return params.get("k") || null;
}

export const EXPIRY_OPTIONS = [
  { label: "Never expires", days: null },
  { label: "Expires in 24 hours", days: 1 },
  { label: "Expires in 7 days", days: 7 },
  { label: "Expires in 30 days", days: 30 },
] as const;

export function expiryFromDays(days: number | null, now = Date.now()): number | null {
  return days === null ? null : now + days * 24 * 60 * 60 * 1000;
}

export function isExpired(expiresAt: number | null | undefined, now = Date.now()): boolean {
  return Boolean(expiresAt && expiresAt <= now);
}

export function expiryLabel(expiresAt: number | null | undefined, now = Date.now()): string | null {
  if (!expiresAt) return null;
  const ms = expiresAt - now;
  if (ms <= 0) return "Expired";
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return "Expires within the hour";
  if (hours < 48) return `Expires in ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.round(hours / 24);
  return `Expires in ${days} days`;
}
