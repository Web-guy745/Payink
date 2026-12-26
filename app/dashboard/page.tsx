"use client";
import { useEffect, useMemo, useState } from "react";
import DashboardShell from "../../components/DashboardShell";
import { LinkIcon, LockIcon, CheckIcon } from "../../components/icons";
import { encodePayload, type PaymentLink, type Receipt } from "../../lib/payink";
import { isExpired } from "../../lib/shortlink";
import { PAID_LABEL, RECENT_RECEIPTS_LABEL, totalPaidInMonth } from "../../lib/pending";
import PageView from "../../components/PageView";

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
  const [copiedId, setCopiedId] = useState("");

  useEffect(() => {
    try {
      setLinks(JSON.parse(localStorage.getItem("payink-links") || "[]"));
      setReceipts(JSON.parse(localStorage.getItem("payink-receipts") || "[]"));
    } catch { /* corrupted storage reads as empty */ }
  }, []);

  const now = new Date();
  const monthName = now.toLocaleString("en-GB", { month: "long" });
  // Receipts on this device are payments this wallet made, so the total
  // is what was paid, not what was received.
  const paidThisMonth = totalPaidInMonth(receipts, now);
  const privateCount = receipts.filter((r) => r.privateRecipient).length;

  const chart = useMemo(() => {
    const range = 30;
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
  }, [receipts]);

  return (
    <DashboardShell active="overview">
      <PageView route="dashboard" />
        <main className="dash-main minimal" id="overview">
          <div className="dash-head">
            <div>
              <h1>{greeting()}</h1>
              <p className="sub">
                {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · Ink Sepolia testnet
              </p>
            </div>
          </div>

          <section className="hero-number" aria-label="Summary">
            <p className="eyebrow">{PAID_LABEL} · {monthName}</p>
            <div className="value">{fmt(paidThisMonth)} ETH</div>
            <svg className="hero-spark" viewBox={`0 0 ${chart.W} ${chart.H}`} role="img" aria-label={`Cumulative paid over 30 days: ${fmt(chart.total)}`}>
              <path d={chart.area} fill="var(--chart-fill)" stroke="none" />
              <path d={chart.line} fill="none" stroke="var(--text)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
            <p className="stat-line">
              {privateCount} private payment{privateCount === 1 ? "" : "s"} · {links.length} active link{links.length === 1 ? "" : "s"} · {receipts.length} receipt{receipts.length === 1 ? "" : "s"}
            </p>
          </section>


          <section className="card overview-panel" aria-label="Paid and recent receipts">
            <div className="chart-col">
              <div className="panel-head">
                <h2>{PAID_LABEL}</h2>
                <span className="muted small">30 days</span>
              </div>
              <div className="chart">
                <svg viewBox={`0 0 ${chart.W} ${chart.H}`} role="img" aria-label={`Cumulative paid over 30 days: ${fmt(chart.total)}`}>
                  <path d={chart.area} fill="var(--chart-fill)" stroke="none" />
                  <path d={chart.line} fill="none" stroke="var(--text)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                  {chart.coords.map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r="4.5" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" />
                  ))}
                </svg>
                <p className="chart-empty">
                  {chart.count === 0
                    ? "No payments in the last 30 days yet."
                    : `${fmt(chart.total)} paid across ${chart.count} payment${chart.count === 1 ? "" : "s"}.`}
                </p>
              </div>
            </div>

            <div className="recent-col" id="recent">
              <div className="panel-head"><h2>{RECENT_RECEIPTS_LABEL}</h2></div>
              {receipts.length === 0 ? (
                <p className="row-box empty-box">No payments yet. Receipts for payments you make will land here.</p>
              ) : (
                <ul className="boxed-list">
                  {receipts.slice(0, 3).map((r) => (
                    <li key={r.txHash}>
                      <a className="row-box" href={`/receipt#${encodePayload(r)}`} aria-label={`Receipt for ${r.amount} ${r.asset}`}>
                        <span className="row-disc">{r.privateRecipient ? <LockIcon /> : <CheckIcon />}</span>
                        <span className="grow">
                          <strong>{r.privateRecipient ? "Private payment" : "Payment"}</strong>
                          <span className="meta">{r.memo || "Payment"} · {relTime(r.paidAt)}</span>
                        </span>
                        <span className="amt">{r.amount} {r.asset}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="card links-panel" id="links" aria-label="Payment links">
            <div className="panel-head">
              <h2>Payment links</h2>
              {links.length > 3 && <span className="muted small">{links.length} total</span>}
            </div>
            {links.length === 0 ? (
              <p className="row-box empty-box">No links yet.</p>
            ) : (
              <ul className="boxed-list">
                {links.map((l) => {
                  const status = receipts.some((r) => r.linkId === l.id)
                    ? "Paid"
                    : isExpired(l.expiresAt) ? "Expired" : "Active";
                  const amount = `${l.amount} ${l.asset === "ETH" ? "ETH" : "TOKEN"}`;
                  return (
                    <li key={l.id}>
                      <div className="row-box link-box">
                        <span className="row-disc">{l.metaAddress ? <LockIcon /> : <LinkIcon />}</span>
                        <span className="grow">
                          <a className="slug" href={l.url}>{displaySlug(l.url, l.id)}</a>
                          <span className="meta">
                            {l.memo || "Payment link"} · {l.metaAddress ? "Private" : "Public"}
                            <span className="meta-extra"> · {amount} · {status}</span>
                          </span>
                        </span>
                        <span className="amt link-amt">{amount}</span>
                        <span className="status-cell">{status}</span>
                        <button
                          className="copy-btn"
                          onClick={async () => {
                            await navigator.clipboard.writeText(l.url);
                            setCopiedId(l.id);
                            setTimeout(() => setCopiedId(""), 2000);
                          }}
                        >
                          {copiedId === l.id ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <p className="dash-foot">Private recipient stays hidden. Amount and time are public on Ink. Payink never holds your funds.</p>
        </main>
    </DashboardShell>
  );
}
