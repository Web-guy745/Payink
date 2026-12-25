"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { isAddress } from "viem";
import SiteNav, { SiteFooter } from "../components/SiteNav";
import { LockIcon, CheckIcon } from "../components/icons";
import {
  encodePayload, validateAmount, validateLink, generateStealthKeys, shortAddr,
  TOKEN, type PaymentLink,
} from "../lib/payink";
import {
  encryptLink, expiryFromDays, expiryLabel, EXPIRY_OPTIONS, generateShortId, shortLinkUrl,
} from "../lib/shortlink";

type FieldErrors = { amount?: string; recipient?: string; meta?: string };
type Created = { url: string; short: boolean; expiresAt: number | null };

const QUICK_AMOUNTS = ["0.001", "0.01", "0.05", "0.1"];

export default function Home() {
  const [amount, setAmount] = useState("0.01");
  const [asset, setAsset] = useState<"ETH" | "TOKEN">("ETH");
  const [memo, setMemo] = useState("");
  const [recipient, setRecipient] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [metaAddress, setMetaAddress] = useState("");
  const [expiryDays, setExpiryDays] = useState<number | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [qr, setQr] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [hasKeys, setHasKeys] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMetaAddress(localStorage.getItem("payink-meta") || "");
    setHasKeys(Boolean(localStorage.getItem("payink-stealth-keys-testnet-only")));
  }, []);

  const symbol = asset === "ETH" ? "ETH" : TOKEN?.symbol || "TOKEN";
  const displayAmount = amount.trim() || "0";
  const recipientValid = isAddress(recipient.trim());

  function fieldError(field: keyof FieldErrors): string | undefined {
    if (field === "amount") return validateAmount(amount) || undefined;
    if (field === "recipient") {
      if (!recipient.trim()) return "Enter the address that should receive the payment.";
      if (!recipientValid) return "That is not a valid Ethereum address (0x + 40 characters).";
    }
    if (field === "meta" && isPrivate) {
      if (!metaAddress.trim()) return "Enable private receiving, or paste your private address.";
      if (!/^st:eth:0x[0-9a-fA-F]{132}$/.test(metaAddress.trim())) return "That private address is not valid.";
    }
    return undefined;
  }

  function showError(field: keyof FieldErrors): string | undefined {
    return touched[field] || errors[field] ? fieldError(field) : undefined;
  }

  function enablePrivateReceiving() {
    if (hasKeys && !confirm("You already have private receiving keys in this browser. Replacing them means payments to old private links cannot be found. Replace anyway?")) return;
    const keys = generateStealthKeys();
    localStorage.setItem("payink-meta", keys.metaAddress);
    localStorage.setItem("payink-stealth-keys-testnet-only", JSON.stringify(keys));
    setMetaAddress(keys.metaAddress);
    setHasKeys(true);
    setNotice("Private receiving is on. Download a backup of your keys below — there is no reset.");
  }

  function backupKeys() {
    const raw = localStorage.getItem("payink-stealth-keys-testnet-only");
    if (!raw) return;
    const blob = new Blob([raw], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "payink-private-keys-testnet.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function pasteRecipient() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) { setRecipient(text.trim()); setTouched((t) => ({ ...t, recipient: true })); }
    } catch {
      setErrors((e) => ({ ...e, recipient: "Clipboard is blocked here. Paste the address manually." }));
    }
  }

  async function create() {
    if (creating) return;
    setTouched({ amount: true, recipient: true, meta: true });
    const errs: FieldErrors = {
      amount: fieldError("amount"),
      recipient: isPrivate ? undefined : fieldError("recipient"),
      meta: fieldError("meta"),
    };
    setErrors(errs);
    if (errs.amount || errs.recipient || errs.meta) {
      document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }

    const expiresAt = expiryFromDays(expiryDays);
    const payload: PaymentLink = {
      v: 1, id: generateShortId(), amount: amount.trim(), asset,
      memo: memo.trim() || undefined, createdAt: Date.now(), expiresAt,
      ...(isPrivate ? { metaAddress: metaAddress.trim() } : { recipient: recipient.trim() as never }),
    };
    const invalid = validateLink(payload);
    if (invalid) { setNotice(invalid); return; }

    setCreating(true);
    setNotice("");
    setCopied(false);
    try {
      // Short link: encrypt here, store ciphertext, key stays in the fragment.
      let url: string | null = null;
      for (let attempt = 0; attempt < 4 && !url; attempt++) {
        const id = attempt === 0 ? payload.id : generateShortId();
        const { record, key } = await encryptLink(id, { ...payload, id });
        const res = await fetch("/api/links", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, record }),
        });
        if (res.status === 201) url = shortLinkUrl(location.origin, id, key);
        else if (res.status === 409) continue; // id collision, retry fresh
        else break; // storage unavailable etc. -> legacy fallback below
      }
      const short = Boolean(url);
      if (!url) {
        url = `${location.origin}/p#${encodePayload(payload)}`;
        setNotice("Short links are unavailable right now, so this is a self-contained long link instead. It works the same way.");
      }
      setCreated({ url, short, expiresAt });
      setQr(await QRCode.toDataURL(url, { width: 440, margin: 1 }));
      const saved = JSON.parse(localStorage.getItem("payink-links") || "[]");
      saved.unshift({ ...payload, url });
      localStorage.setItem("payink-links", JSON.stringify(saved.slice(0, 50)));
      document.getElementById("preview")?.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch {
      setNotice("Could not create the link. Check your connection and try again.");
    } finally {
      setCreating(false);
    }
  }

  async function copyLink() {
    if (!created) return;
    await navigator.clipboard.writeText(created.url);
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  async function shareLink() {
    if (!created) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Payink on Ink", text: `Pay ${displayAmount} ${symbol} on Ink Sepolia`, url: created.url });
        return;
      } catch { /* user dismissed the share sheet */ return; }
    }
    await copyLink();
  }

  function createAnother() {
    setCreated(null);
    setQr("");
    setMemo("");
    setNotice("");
    document.getElementById("create")?.scrollIntoView({ behavior: "smooth" });
  }

  const amountError = showError("amount");
  const recipientError = showError("recipient");
  const metaError = showError("meta");

  return (
    <>
      <SiteNav />
      <main className="landing">
        <section className="hero">
          <p className="eyebrow">Payink on Ink · Testnet</p>
          <h1>Get paid with a link.</h1>
          <p className="sub">
            Create a short link. Share it anywhere. They pay on Ink Sepolia, straight
            to your wallet, with no account and no custody. Private when you want it.
          </p>
          <div className="hero-actions">
            <a className="btn" href="#create">Create a payment link</a>
            <a className="btn ghost" href="/dashboard">See the dashboard</a>
          </div>
          <p className="hero-caption">Free to create · Ink Sepolia testnet · You approve in your wallet</p>
        </section>

        <section className="showcase" id="preview" aria-label="Payment request preview">
          <div>
            <p className="eyebrow">{created ? "Your link is ready" : "Payment request"}</p>
            <div className="showcase-amount">{displayAmount} {symbol}</div>
            <p className="showcase-memo">
              {memo || "Your memo here"} · Ink Sepolia
              {created && expiryLabel(created.expiresAt) ? ` · ${expiryLabel(created.expiresAt)}` : ""}
            </p>
            <div style={{ marginTop: 16 }}>
              <div className="detail"><span>You receive</span><span>{displayAmount} {symbol}</span></div>
              <div className="detail"><span>Network</span><span>Ink Sepolia (testnet)</span></div>
              <div className="detail"><span>Gas</span><span>Paid in test ETH by payer</span></div>
              <div className="detail"><span>Recipient</span><span>{isPrivate ? "Private recipient" : "Public address"}</span></div>
            </div>
            <div className="honest">
              {isPrivate
                ? "Their address stays private. Your wallet, the amount and the time are public on Ink."
                : "Wallet, recipient, amount and time are public on Ink. Turn on private payment to hide the recipient."}
            </div>
            {created ? (
              <>
                <div className="linkbox short" aria-label="Your payment link">{created.url}</div>
                <p className="caption" style={{ marginTop: 8 }}>
                  {created.short
                    ? "Short link. Payment details are encrypted; the key after #k= never reaches our server. Anyone with the full link can open it, so share it like an invoice."
                    : "Self-contained link. Payment details travel inside the link itself."}
                </p>
                <div className="share-row">
                  <button className="btn btn-small" onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
                  <button className="btn ghost btn-small" onClick={shareLink}>Share</button>
                  <a className="btn ghost btn-small" href={created.url}>Open pay page</a>
                  <button className="btn ghost btn-small" onClick={createAnother}>Create another</button>
                </div>
              </>
            ) : (
              <a className="btn full" href="#create">Pay {displayAmount} {symbol}</a>
            )}
            {notice && <p className="notice" role="status" style={{ marginTop: 16 }}>{notice}</p>}
          </div>
          <div className="showcase-side">
            <div className="qr-box">
              {qr ? (
                <img src={qr} alt="QR code for your payment link" />
              ) : (
                <div className="qr-placeholder">
                  <svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 20h1M14 20h3" />
                  </svg>
                  <div className="caption">Your QR appears here</div>
                </div>
              )}
            </div>
            {qr && (
              <a className="btn ghost btn-small" style={{ marginTop: 12 }} href={qr} download="payink-qr.png">
                Download QR
              </a>
            )}
            <h2>Scan. Approve. Done.</h2>
            <ul className="feature-list">
              <li>
                <span className="feature-icon"><LockIcon /></span>
                <div><strong>Private recipient</strong><span>Fresh address for every payment.</span></div>
              </li>
              <li>
                <span className="feature-icon"><CheckIcon /></span>
                <div><strong>No account</strong><span>Short link, encrypted details, key stays with you.</span></div>
              </li>
              <li>
                <span className="feature-icon"><CheckIcon /></span>
                <div><strong>No custody</strong><span>Funds go straight to your wallet.</span></div>
              </li>
            </ul>
            <p className="showcase-link">{created?.url || "Your short payment link will appear here once created."}</p>
          </div>
        </section>

        <section className="create-section" id="create">
          <div className="create-head">
            <p className="eyebrow">Create</p>
            <h2>Make your link.</h2>
          </div>
          <div className="create-grid">
            <section className="card" aria-label="Create a payment link">
              <h3>Create a link</h3>
              <p className="muted small" style={{ marginTop: 8 }}>
                Testnet only. Amounts are in test {symbol} on Ink Sepolia.
              </p>
              <label htmlFor="amount">Amount</label>
              <div className="row">
                <input
                  id="amount" inputMode="decimal" autoComplete="off" value={amount}
                  aria-invalid={Boolean(amountError)} aria-describedby={amountError ? "amount-error" : undefined}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                  onBlur={() => setTouched((t) => ({ ...t, amount: true }))}
                />
                <select aria-label="Asset" value={asset} onChange={(e) => setAsset(e.target.value as never)} style={{ flex: "0 0 120px" }}>
                  <option value="ETH">ETH</option>
                  {TOKEN && <option value="TOKEN">{TOKEN.symbol}</option>}
                </select>
              </div>
              <div className="chip-row" role="group" aria-label="Quick amounts">
                {QUICK_AMOUNTS.map((q) => (
                  <button key={q} type="button" className={`amount-chip${amount === q ? " active" : ""}`} onClick={() => setAmount(q)}>
                    {q}
                  </button>
                ))}
              </div>
              {amountError && <p className="field-error" id="amount-error" role="alert">{amountError}</p>}

              <label htmlFor="memo">Memo (optional)</label>
              <input id="memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Invoice #42" maxLength={80} />
              <p className="caption" style={{ marginTop: 6 }}>{memo.length}/80 · shown to the payer</p>

              <label htmlFor="expiry">Link expiry</label>
              <select
                id="expiry"
                value={expiryDays === null ? "never" : String(expiryDays)}
                onChange={(e) => setExpiryDays(e.target.value === "never" ? null : Number(e.target.value))}
              >
                {EXPIRY_OPTIONS.map((o) => (
                  <option key={o.label} value={o.days === null ? "never" : o.days}>{o.label}</option>
                ))}
              </select>

              <div className="toggle-row" id="private">
                <div>
                  <strong>Private payment</strong>
                  <div className="muted small">Recipient address stays hidden. Amount stays visible.</div>
                </div>
                <button type="button" className="switch" role="switch" aria-checked={isPrivate} aria-label="Private payment" onClick={() => setIsPrivate(!isPrivate)} />
              </div>
              {isPrivate ? (
                <>
                  <label htmlFor="meta">Your private address</label>
                  <input
                    id="meta" value={metaAddress} placeholder="st:eth:0x…" autoComplete="off" spellCheck={false}
                    aria-invalid={Boolean(metaError)} aria-describedby={metaError ? "meta-error" : undefined}
                    onChange={(e) => setMetaAddress(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, meta: true }))}
                  />
                  {metaError && <p className="field-error" id="meta-error" role="alert">{metaError}</p>}
                  <div className="share-row">
                    <button className="btn ghost btn-small" onClick={enablePrivateReceiving}>
                      {hasKeys ? "Replace private keys" : "Enable private receiving"}
                    </button>
                    {hasKeys && (
                      <button className="btn ghost btn-small" onClick={backupKeys}>Download key backup</button>
                    )}
                  </div>
                  <p className="caption" style={{ marginTop: 8 }}>
                    Testnet keys are stored in this browser only. Lose them and private payments cannot be found. No reset.
                  </p>
                </>
              ) : (
                <>
                  <label htmlFor="recipient">Recipient address</label>
                  <div className="row">
                    <input
                      id="recipient" value={recipient} placeholder="0x…" autoComplete="off" spellCheck={false}
                      aria-invalid={Boolean(recipientError)} aria-describedby={recipientError ? "recipient-error" : undefined}
                      onChange={(e) => setRecipient(e.target.value)}
                      onBlur={() => setTouched((t) => ({ ...t, recipient: true }))}
                    />
                    <button type="button" className="btn ghost" style={{ flex: "0 0 auto" }} onClick={pasteRecipient}>Paste</button>
                  </div>
                  {recipientError
                    ? <p className="field-error" id="recipient-error" role="alert">{recipientError}</p>
                    : recipientValid && <p className="field-ok">Receiving at {shortAddr(recipient.trim())} on Ink Sepolia.</p>}
                </>
              )}
              <button className="btn full" style={{ marginTop: 24 }} onClick={create} disabled={creating} aria-busy={creating}>
                {creating ? "Creating your short link…" : "Create link"}
              </button>
              <p className="caption" style={{ marginTop: 12, textAlign: "center" }}>
                No account. No custody. Testnet only.
              </p>
            </section>

            <aside className="card side-card" aria-label="Private payment">
              <img className="guardian" src="/guardian-private.png" alt="Guardian, the Payink mascot, holding a lock" />
              <h3>Private when you want.</h3>
              <p>
                Private payment sends to a fresh one-time address, so your wallet
                stays hidden. The sender, amount and time stay public on Ink.
                Private recipient, never anonymous.
              </p>
              <p>Payink never holds your funds. Every payment goes straight to the recipient.</p>
            </aside>
          </div>
        </section>

        <section className="how-section" id="how">
          <div className="create-head" style={{ marginBottom: 0 }}>
            <p className="eyebrow">How it works</p>
            <h2>Three taps. No account.</h2>
          </div>
          <div className="how-grid">
            <div className="card">
              <span className="feature-icon"><CheckIcon /></span>
              <h3>1. Create</h3>
              <p>Set an amount and memo. Choose a public address or a private recipient, and how long the link lives.</p>
            </div>
            <div className="card">
              <span className="feature-icon"><CheckIcon /></span>
              <h3>2. Share</h3>
              <p>Send the short link or QR anywhere. Details are encrypted; the key travels inside the link, never to our server.</p>
            </div>
            <div className="card">
              <span className="feature-icon"><LockIcon /></span>
              <h3>3. Get paid</h3>
              <p>They approve in their wallet on Ink Sepolia. Funds land straight with you.</p>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
