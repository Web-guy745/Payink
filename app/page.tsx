"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import SiteNav, { SiteFooter } from "../components/SiteNav";
import { LockIcon, CheckIcon } from "../components/icons";
import { encodePayload, validateLink, generateStealthKeys, TOKEN, type PaymentLink } from "../lib/payink";

export default function Home() {
  const [amount, setAmount] = useState("0.01");
  const [asset, setAsset] = useState<"ETH" | "TOKEN">("ETH");
  const [memo, setMemo] = useState("");
  const [recipient, setRecipient] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [metaAddress, setMetaAddress] = useState("");
  const [link, setLink] = useState("");
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => { setMetaAddress(localStorage.getItem("payink-meta") || ""); }, []);

  function enablePrivateReceiving() {
    const keys = generateStealthKeys();
    localStorage.setItem("payink-meta", keys.metaAddress);
    localStorage.setItem("payink-stealth-keys-testnet-only", JSON.stringify(keys));
    setMetaAddress(keys.metaAddress);
  }

  async function create() {
    setError(""); setCopied(false);
    const payload: PaymentLink = {
      v: 1, id: Math.random().toString(36).slice(2, 10), amount, asset,
      memo: memo || undefined, createdAt: Date.now(),
      ...(isPrivate ? { metaAddress: metaAddress.trim() } : { recipient: recipient.trim() as never }),
    };
    const err = validateLink(payload);
    if (err) { setError(err); return; }
    const url = `${location.origin}/p#${encodePayload(payload)}`;
    setLink(url);
    setQr(await QRCode.toDataURL(url, { width: 440, margin: 1 }));
    const saved = JSON.parse(localStorage.getItem("payink-links") || "[]");
    saved.unshift({ ...payload, url });
    localStorage.setItem("payink-links", JSON.stringify(saved.slice(0, 50)));
    document.getElementById("preview")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const symbol = asset === "ETH" ? "ETH" : TOKEN?.symbol || "TOKEN";
  const displayAmount = amount.trim() || "0";

  return (
    <>
      <SiteNav />
      <main className="landing">
        <section className="hero">
          <p className="eyebrow">Payink on Ink · Testnet</p>
          <h1>Get paid with a link.</h1>
          <p className="sub">
            Create a link. Share it anywhere. They pay on Ink Sepolia, straight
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
            <p className="eyebrow">Payment request</p>
            <div className="showcase-amount">{displayAmount} {symbol}</div>
            <p className="showcase-memo">{memo || "Your memo here"} · Ink Sepolia</p>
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
            {link ? (
              <a className="btn full" href={link}>Pay {displayAmount} {symbol}</a>
            ) : (
              <a className="btn full" href="#create">Pay {displayAmount} {symbol}</a>
            )}
            {link && (
              <>
                <div className="linkbox" style={{ marginTop: 16 }}>{link}</div>
                <div className="share-row">
                  <button className="btn btn-small" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>
                    {copied ? "Copied" : "Copy link"}
                  </button>
                  <a className="btn ghost btn-small" href={link}>Open pay page</a>
                </div>
              </>
            )}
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
            <h2>Scan. Approve. Done.</h2>
            <ul className="feature-list">
              <li>
                <span className="feature-icon"><LockIcon /></span>
                <div><strong>Private recipient</strong><span>Fresh address for every payment.</span></div>
              </li>
              <li>
                <span className="feature-icon"><CheckIcon /></span>
                <div><strong>No account</strong><span>The link carries the payment details.</span></div>
              </li>
              <li>
                <span className="feature-icon"><CheckIcon /></span>
                <div><strong>No custody</strong><span>Funds go straight to your wallet.</span></div>
              </li>
            </ul>
            <p className="showcase-link">{link || "Your payment link will appear here once created."}</p>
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
                <input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                <select aria-label="Asset" value={asset} onChange={(e) => setAsset(e.target.value as never)} style={{ flex: "0 0 120px" }}>
                  <option value="ETH">ETH</option>
                  {TOKEN && <option value="TOKEN">{TOKEN.symbol}</option>}
                </select>
              </div>
              <label htmlFor="memo">Memo (optional)</label>
              <input id="memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Invoice #42" maxLength={80} />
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
                  <input id="meta" value={metaAddress} onChange={(e) => setMetaAddress(e.target.value)} placeholder="st:eth:0x…" />
                  {!metaAddress && (
                    <button className="btn ghost btn-small" style={{ marginTop: 12 }} onClick={enablePrivateReceiving}>
                      Enable private receiving
                    </button>
                  )}
                  <p className="caption" style={{ marginTop: 8 }}>
                    Testnet keys are stored in this browser only. Lose them and private payments cannot be found. No reset.
                  </p>
                </>
              ) : (
                <>
                  <label htmlFor="recipient">Recipient address</label>
                  <input id="recipient" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="0x…" />
                </>
              )}
              {error && <p className="error" role="alert" style={{ marginTop: 16 }}>{error}</p>}
              <button className="btn full" style={{ marginTop: 24 }} onClick={create}>Create link</button>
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
              <p>Set an amount and memo. Choose a public address or a private recipient.</p>
            </div>
            <div className="card">
              <span className="feature-icon"><CheckIcon /></span>
              <h3>2. Share</h3>
              <p>Send the link or QR anywhere. The payment details travel inside the link.</p>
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
