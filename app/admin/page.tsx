import type { Metadata } from "next";
import { cookies } from "next/headers";
import AdminLogin from "../../components/AdminLogin";
import AdminLogout from "../../components/AdminLogout";
import SiteNav, { SiteFooter } from "../../components/SiteNav";
import { ANALYTICS_RETENTION_DAYS, summarizeAnalytics } from "../../lib/analytics";
import {
  ADMIN_COOKIE, adminConfigured, countChainAnnouncements,
  listAnalyticsEvents, verifyAdminSession,
} from "../../lib/analytics-server";

export const metadata: Metadata = {
  title: "Payink on Ink — Testnet analytics",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function Breakdown({ title, data }: { title: string; data: Record<string, number> }) {
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <section className="card admin-panel" aria-label={title}>
      <h3>{title}</h3>
      {rows.length === 0 ? <p className="muted small">No data yet.</p> : rows.map(([label, count]) => (
        <div className="detail" key={label}><span>{label.replace(/_/g, " ")}</span><strong>{count}</strong></div>
      ))}
    </section>
  );
}

export default async function AdminPage() {
  const session = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!verifyAdminSession(session)) {
    return (<><SiteNav /><AdminLogin configured={adminConfigured()} /><SiteFooter /></>);
  }

  const [{ events, truncated }, chainAnnouncements] = await Promise.all([
    listAnalyticsEvents(),
    countChainAnnouncements(),
  ]);
  const summary = summarizeAnalytics(events);
  const confirmed = summary.byEvent.payment_confirmed || 0;
  const started = summary.byEvent.payment_started || 0;
  const maxDay = Math.max(1, ...summary.byDay.map((d) => d.events));

  return (
    <>
      <SiteNav />
      <main className="admin-main">
        <header className="admin-head">
          <div>
            <p className="eyebrow">Payink on Ink · Ink Sepolia</p>
            <h1>Testnet analytics</h1>
            <p className="muted">
              Aggregate only. No memos, recipients, keys, wallet profiles, IP
              addresses or exact amounts. Events expire after {ANALYTICS_RETENTION_DAYS} days.
            </p>
          </div>
          <AdminLogout />
        </header>

        {truncated && (
          <p className="notice warn" role="status">
            Showing the first 10,000 stored events. Older aggregate export is
            needed before volume grows past this window.
          </p>
        )}

        <section className="admin-stats" aria-label="Headline numbers">
          <div className="card admin-stat"><span>Approx. unique testers</span><strong>{summary.approxUniqueTesters}</strong><small>Monthly rotating anonymous id, salted before storage</small></div>
          <div className="card admin-stat"><span>Links created</span><strong>{summary.byEvent.link_created || 0}</strong><small>{summary.byMode.private || 0} private · {summary.byMode.public || 0} public events</small></div>
          <div className="card admin-stat"><span>Payments confirmed</span><strong>{confirmed}</strong><small>{started ? `${Math.round((confirmed / started) * 100)}% of started` : "Verified on Ink Sepolia"}</small></div>
          <div className="card admin-stat"><span>Announcements on chain</span><strong>{chainAnnouncements ?? "—"}</strong><small>{chainAnnouncements === null ? "RPC unavailable; browser-reported count below" : "ERC-5564 scheme 1, recent block window"}</small></div>
        </section>

        <section className="card admin-panel" aria-label="Conversion funnel">
          <h3>Funnel</h3>
          {summary.funnel.map((row) => (
            <div className="detail" key={row.step}>
              <span>{row.step}</span>
              <strong>{row.count}{row.conversionFromPrevious !== null ? <small className="muted"> · {row.conversionFromPrevious}%</small> : null}</strong>
            </div>
          ))}
          <p className="caption" style={{ marginTop: 12 }}>
            Steps are event counts, not the same people tracked end to end.
            Payment and announcement counts are verified on chain and deduplicated.
          </p>
        </section>

        <section className="card admin-panel" aria-label="Last 14 days">
          <h3>Last 14 days</h3>
          <div className="admin-days">
            {summary.byDay.map((d) => (
              <div className="admin-day" key={d.day} title={`${d.day}: ${d.events} events, ${d.linksCreated} links, ${d.paymentsConfirmed} payments`}>
                <div className="admin-bar" style={{ height: `${Math.max(4, (d.events / maxDay) * 100)}%` }} />
                <span>{d.day.slice(5)}</span>
                <strong>{d.events}</strong>
              </div>
            ))}
          </div>
        </section>

        <div className="admin-grid">
          <Breakdown title="Routes" data={summary.byRoute} />
          <Breakdown title="Devices" data={summary.byDevice} />
          <Breakdown title="Payment errors" data={summary.byError} />
          <Breakdown title="Amount buckets" data={summary.byAmountBucket} />
        </div>

        <p className="caption">
          {summary.totalEvents} events in the retention window. Historical
          local receipts from other browsers cannot be reconstructed; this
          dashboard counts activity from deployment onward, plus public
          ERC-5564 announcements already on chain.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
