"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { isAddress } from "viem";
import SiteNav, { SiteFooter } from "../components/SiteNav";
import { LockIcon } from "../components/icons";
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
  const [step, setStep] = useState<1 | 2>(1);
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
    setStep(1);
    document.getElementById("create")?.scrollIntoView({ behavior: "smooth" });
  }

  const amountError = showError("amount");
  const recipientError = showError("recipient");
  const metaError = showError("meta");

  return (
    <>
      <SiteNav minimal />
      <main className="landing minimal">
        <section className="eraora-hero">
          <div className="eraora-copy">
            <h1>Get paid<br />with a<br /><span className="hl" data-text="link.">link.</span></h1>
            <div className="eraora-rule" aria-hidden="true" />
            <p className="eraora-sub">
              One link. Straight to your wallet.<br />
              Private if you want.
            </p>
            <a className="eraora-cta" href="#create">
              <span>create link</span>
              <span aria-hidden="true">›</span>
            </a>
            <p className="eraora-note">Payink on Ink · Ink Sepolia testnet · test {symbol}</p>
          </div>
          <div className="eraora-visual" aria-hidden="true">
            <div className="eraora-stem" />
            <svg className="eraora-ring" viewBox="0 0 200 200" fill="none" aria-hidden="true">
              <circle cx="100" cy="100" r="88" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeDasharray="492 61" transform="rotate(38 100 100)" />
              <circle cx="176" cy="52" r="7" fill="currentColor" />
              <circle cx="188" cy="104" r="7" fill="currentColor" />
            </svg>
            <img className="eraora-guardian" src="/guardian-wave.png" alt="" />
          </div>
        </section>

        {created && (
        <section className="showcase minimal-card" id="preview" aria-label="Your payment link">
          <div className="request-head">
            <p className="eyebrow">Your link is ready</p>
            <span className="privacy-pill">
              {isPrivate ? <><LockIcon /> Private recipient</> : "Public recipient"}
            </span>
          </div>
          <div className="request-main">
            <div>
              <div className="showcase-amount">{displayAmount} {symbol}</div>
              <p className="showcase-memo">
                {memo || "Your memo here"} · Ink Sepolia
                {expiryLabel(created.expiresAt) ? ` · ${expiryLabel(created.expiresAt)}` : ""}
              </p>
            </div>
            <div className="qr-box">
              {qr ? (
                <img src={qr} alt="QR code for your payment link" />
              ) : (
                <div className="qr-placeholder">
                  <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 20h1M14 20h3" />
                  </svg>
                  <div className="caption">Your QR appears here</div>
                </div>
              )}
            </div>
          </div>
              <div className="linkbox short" aria-label="Your payment link">{created.url}</div>
              <p className="caption request-note">
                {created.short
                  ? "Short link. Details are encrypted; the key after #k= never reaches our server. Anyone with the full link can open it, so share it like an invoice."
                  : "Self-contained link. Payment details travel inside the link itself."}
              </p>
              <div className="share-row">
                <button className="btn btn-small" onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
                <button className="btn ghost btn-small" onClick={shareLink}>Share</button>
                <a className="btn ghost btn-small" href={created.url}>Open pay page</a>
                {qr && <a className="btn ghost btn-small" href={qr} download="payink-qr.png">Download QR</a>}
                <button className="btn ghost btn-small" onClick={createAnother}>Create another</button>
              </div>
          <p className="honest-line">
            {isPrivate
              ? "Their address stays private. Amount and time are public on Ink."
              : "Wallet, recipient, amount and time are public on Ink."}
          </p>
          {notice && <p className="notice" role="status">{notice}</p>}
        </section>
        )}

        <section className="create-section" id="create">
          <div className="create-head">
            <h2>Make your link.</h2>
          </div>
          <div className="create-single">
            <section className="card create-card" aria-label="Create a payment link" data-step={step}>
              <h3 className="sr-only">Create a link</h3>
              <div className="create-progress" aria-hidden="true">
                <span>{step} of 2</span>
                <div className="progress-track"><div className="progress-fill" style={{ width: step === 1 ? "50%" : "100%" }} /></div>
              </div>
              <p className="muted small create-note">
                Testnet only. Amounts are in test {symbol} on Ink Sepolia.
              </p>

              <div className="step-panel step-1">
                <label htmlFor="amount">Amount</label>
                <div className="row">
                  <input
                    id="amount" inputMode="decimal" autoComplete="off" value={amount}
                    aria-invalid={Boolean(amountError)} aria-describedby={amountError ? "amount-error" : undefined}
                    onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                    onBlur={() => setTouched((t) => ({ ...t, amount: true }))}
                  />
                  <div className="chip-row asset-chips" role="group" aria-label="Asset">
                    <button type="button" className={`amount-chip${asset === "ETH" ? " active" : ""}`} aria-pressed={asset === "ETH"} onClick={() => setAsset("ETH")}>ETH</button>
                    {TOKEN && (
                      <button type="button" className={`amount-chip${asset === "TOKEN" ? " active" : ""}`} aria-pressed={asset === "TOKEN"} onClick={() => setAsset("TOKEN")}>{TOKEN.symbol}</button>
                    )}
                  </div>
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

                <label id="expiry-label">Link expiry</label>
                <div className="chip-row" role="group" aria-labelledby="expiry-label">
                  {EXPIRY_OPTIONS.map((o) => (
                    <button
                      key={o.label} type="button"
                      className={`amount-chip${expiryDays === o.days ? " active" : ""}`}
                      aria-pressed={expiryDays === o.days}
                      onClick={() => setExpiryDays(o.days)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>

                <div className="toggle-row" id="private">
                  <div>
                    <strong>Private payment</strong>
                    <div className="muted small">Recipient address stays hidden. Amount stays visible.</div>
                  </div>
                  <button type="button" className="switch" role="switch" aria-checked={isPrivate} aria-label="Private payment" onClick={() => setIsPrivate(!isPrivate)} />
                </div>
              </div>

              <div className="step-panel step-2">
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
                <p className="honest create-honest">
                  {isPrivate
                    ? "Their address stays private. Amount and time are public on Ink."
                    : "Wallet, recipient, amount and time are public on Ink."}
                </p>
              </div>

              <div className="create-actions">
                {step === 2 && (
                  <button type="button" className="btn ghost create-back" onClick={() => setStep(1)}>Back</button>
                )}
                {step === 1 && (
                  <button
                    type="button" className="btn full create-next"
                    onClick={() => {
                      setTouched((t) => ({ ...t, amount: true }));
                      if (fieldError("amount")) { document.getElementById("amount")?.focus(); return; }
                      setStep(2);
                      document.getElementById("create")?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    Continue
                  </button>
                )}
                <button className="btn full create-submit" onClick={create} disabled={creating} aria-busy={creating}>
                  {creating ? "Creating your short link…" : "Create link"}
                </button>
              </div>
              <p className="caption" style={{ marginTop: 12, textAlign: "center" }}>
                No account. No custody. Testnet only.
              </p>
            </section>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
