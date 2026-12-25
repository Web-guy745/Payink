"use client";
import { useEffect, useMemo, useState } from "react";
import ThemeToggle from "../../components/ThemeToggle";
import { GridIcon, LinkIcon, LockIcon, ReceiptIcon, SearchIcon, CheckIcon, HomeIcon, WalletIcon } from "../../components/icons";
import { encodePayload, type PaymentLink, type Receipt } from "../../lib/payink";
import { isExpired } from "../../lib/shortlink";

function displaySlug(url: string, id: string): string {
  try {
    const u = new URL(url);
    return u.pathname.startsWith("/p/") && u.pathname.length > 3
      ? `${u.host}${u.pathname}`
      : `${u.host}/p/${id} (long link)`;
  } catch {
    return `payink.link/p/${id}`;
  }
}

type SavedLink = PaymentLink & { url: string };
type Filter = "all" | "private" | "public";
type Range = 30 | 90 | 365;

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning.";
  if (h < 18) return "Good afternoon.";
  return "Good evening.";
}
function relTime(ts: number) {
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? "" : "s"} ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}
const fmt = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 6 });

export default function Dashboard() {
  const [links, setLinks] = useState<SavedLink[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [privateOn, setPrivateOn] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [range, setRange] = useState<Range>(30);
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState("");

  useEffect(() => {
    try {
      setLinks(JSON.parse(localStorage.getItem("payink-links") || "[]"));
      setReceipts(JSON.parse(localStorage.getItem("payink-receipts") || "[]"));
      setPrivateOn(Boolean(localStorage.getItem("payink-meta")));
    } catch { /* corrupted storage reads as empty */ }
  }, []);

  const now = new Date();
  const monthName = now.toLocaleString("en-GB", { month: "long" });
  const receivedThisMonth = receipts
    .filter((r) => { const d = new Date(r.paidAt); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); })
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const privateCount = receipts.filter((r) => r.privateRecipient).length;
  const privatePct = receipts.length ? Math.round((privateCount / receipts.length) * 100) : 0;
  const privateLinks = links.filter((l) => l.metaAddress).length;

  const chart = useMemo(() => {
    const cutoff = Date.now() - range * 24 * 60 * 60 * 1000;
    const inRange = receipts.filter((r) => r.paidAt >= cutoff).sort((a, b) => a.paidAt - b.paidAt);
    let cumulative = 0;
    const points = inRange.map((r) => {
      cumulative += Number(r.amount) || 0;
      return { x: (r.paidAt - cutoff) / (range * 24 * 60 * 60 * 1000), y: cumulative };
    });
    const maxY = Math.max(cumulative, 0.000001);
    const W = 640, H = 220, PAD = 8;
    const coords = points.map((p) => [PAD + p.x * (W - PAD * 2), H - 24 - (p.y / maxY) * (H - 64)] as const);
    const line = coords.length
      ? `M ${PAD} ${H - 24} ` + coords.map(([x, y]) => `L ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ")
      : `M ${PAD} ${H - 24} L ${W - PAD} ${H - 24}`;
    const area = `${line} L ${W - PAD} ${H - 24} Z`;
    return { line, area, coords, total: cumulative, count: inRange.length, W, H };
  }, [receipts, range]);

  const visibleLinks = links.filter((l) => {
    if (filter === "private" && !l.metaAddress) return false;
    if (filter === "public" && l.metaAddress) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${l.memo || ""} ${l.id} ${l.amount}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div className="dash">
      <aside className="sidebar">
        <a href="/" aria-label="Payink on Ink home"><img className="logo" src="/logo-mono-black.png" alt="payink" /></a>
        <a className="side-item active" href="#overview"><GridIcon /> Overview</a>
        <a className="side-item" href="#links"><LinkIcon /> Payment links</a>
        <a className="side-item" href="#inbox"><LockIcon /> Private inbox</a>
        <a className="side-item" href="#inbox"><ReceiptIcon /> Receipts</a>
        <a className="side-item" href="/#create"><WalletIcon /> Create link</a>
        <div className="spacer" />
        <ThemeToggle labelled />
        <div className="private-card">
          <LockIcon />
          <h3>{privateOn ? "Private receiving is on" : "Private receiving is off"}</h3>
          <p>{privateOn
            ? "Payments land at fresh addresses. Your wallet stays hidden."
            : "Enable it when creating a private link. Your wallet stays hidden."}</p>
        </div>
      </aside>

      <div>
        <div className="dash-topbar">
          <a className="brand" href="/" aria-label="Payink on Ink home"><img className="logo" src="/logo-mono-black.png" alt="payink" /></a>
          <div className="spacer" />
          <ThemeToggle />
          <a className="btn btn-nav" href="/#create">+ New link</a>
        </div>

        <main className="dash-main" id="overview">
          <div className="dash-head">
            <div>
              <h1>{greeting()}</h1>
              <p className="sub">
                {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · Ink Sepolia testnet
              </p>
            </div>
            <div className="dash-tools">
              <div className="search-box">
                <SearchIcon />
                <input
                  type="search" placeholder="Search links, receipts" aria-label="Search links and receipts"
                  value={query} onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <a className="btn btn-nav" href="/#create">+ New link</a>
            </div>
          </div>

          <section className="stats" aria-label="Summary">
            <div className="stat hero-stat">
              <p className="eyebrow">Received · {monthName}</p>
              <div className="value">{fmt(receivedThisMonth)} ETH</div>
              <p className="note">Testnet · stored in this browser</p>
            </div>
            <div className="stat">
              <p className="eyebrow">Private payments</p>
              <div className="value">{privateCount}</div>
              <p className="note">of {receipts.length} payments · {privatePct}%</p>
            </div>
            <div className="stat">
              <p className="eyebrow">Active links</p>
              <div className="value">{links.length}</div>
              <p className="note">{privateLinks} private · {links.length - privateLinks} public</p>
            </div>
            <div className="stat">
              <p className="eyebrow">Receipts</p>
              <div className="value">{receipts.length}</div>
              <p className="note">Verified on Ink Sepolia</p>
            </div>
          </section>

          <div className="dash-mid">
            <section className="card" aria-label="Received chart">
              <div className="panel-head">
                <h2>Received</h2>
                <div className="pills" role="group" aria-label="Chart range">
                  {([30, 90, 365] as Range[]).map((r) => (
                    <button key={r} className={range === r ? "active" : ""} onClick={() => setRange(r)} aria-pressed={range === r}>
                      {r === 365 ? "Year" : `${r} days`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="chart">
                <svg viewBox={`0 0 ${chart.W} ${chart.H}`} role="img" aria-label={`Cumulative received over ${range} days: ${fmt(chart.total)}`}>
                  {[0.25, 0.55, 0.85].map((f) => (
                    <line key={f} x1="8" x2={chart.W - 8} y1={chart.H * f} y2={chart.H * f} stroke="var(--hair)" strokeWidth="1" />
                  ))}
                  <path d={chart.area} fill="var(--chart-fill)" stroke="none" />
                  <path d={chart.line} fill="none" stroke="var(--text)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                  {chart.coords.map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r="4.5" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" />
                  ))}
                </svg>
                {chart.count === 0
                  ? <p className="chart-empty">No payments in this range yet. Create a link and share it to get started.</p>
                  : <p className="chart-empty">{fmt(chart.total)} received across {chart.count} payment{chart.count === 1 ? "" : "s"}.</p>}
              </div>
            </section>

            <section className="card" id="inbox" aria-label="Private inbox">
              <div className="panel-head">
                <h2>Private inbox</h2>
                <span className="muted small">{receipts.length} total</span>
              </div>
              {receipts.length === 0 ? (
                <p className="empty">No payments yet. Private payments will land here, recipient hidden.</p>
              ) : (
                <ul className="inbox-list">
                  {receipts.slice(0, 6).map((r) => (
                    <li key={r.txHash}>
                      <span className="feature-icon">{r.privateRecipient ? <LockIcon /> : <CheckIcon />}</span>
                      <div className="grow">
                        <strong>{r.privateRecipient ? "Private payment received" : "Payment received"}</strong>
                        <div className="meta">{r.memo || "Payment"} · {relTime(r.paidAt)}</div>
                      </div>
                      <span className="amt">+{r.amount} {r.asset}</span>
                      <a className="chip-btn" href={`/receipt#${encodePayload(r)}`}>Receipt</a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="card links-panel" id="links" aria-label="Payment links">
            <div className="panel-head">
              <h2>Payment links</h2>
              <div className="pills" role="group" aria-label="Filter links">
                {(["all", "private", "public"] as Filter[]).map((f) => (
                  <button key={f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)} aria-pressed={filter === f}>
                    {f[0].toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            {visibleLinks.length === 0 ? (
              <p className="empty">
                {links.length === 0
                  ? <>No links yet. <a href="/#create">Create your first link</a>.</>
                  : "No links match this filter or search."}
              </p>
            ) : (
              <div className="link-rows">
                {visibleLinks.map((l) => (
                  <div className="link-row" key={l.id}>
                    <div>
                      <div className="slug">{displaySlug(l.url, l.id)}</div>
                      <div className="kind">{l.metaAddress ? "Private" : "Public"}</div>
                    </div>
                    <div className="memo-cell">{l.memo || "Payment link"}</div>
                    <div className="amount-cell">{l.amount} {l.asset === "ETH" ? "ETH" : "TOKEN"}</div>
                    <div className="status-cell">
                      {receipts.some((r) => r.linkId === l.id)
                        ? "Paid"
                        : isExpired(l.expiresAt)
                          ? "Expired"
                          : "Active"} · {new Date(l.createdAt).toLocaleDateString("en-GB")}
                    </div>
                    <div className="link-actions">
                      <button
                        className="chip-btn"
                        onClick={async () => {
                          await navigator.clipboard.writeText(l.url);
                          setCopiedId(l.id);
                          setTimeout(() => setCopiedId(""), 2000);
                        }}
                      >
                        {copiedId === l.id ? "Copied" : "Copy"}
                      </button>
                      <a className="chip-btn" href={l.url}>Open</a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Dashboard">
        <a className="active" href="#overview"><HomeIcon /> Overview</a>
        <a href="#links"><LinkIcon /> Links</a>
        <a href="#inbox"><LockIcon /> Inbox</a>
        <a href="/#create"><WalletIcon /> Create</a>
      </nav>
    </div>
  );
}
