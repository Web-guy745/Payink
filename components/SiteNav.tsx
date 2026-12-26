import ThemeToggle from "./ThemeToggle";

/* minimal = landing entry screen: logo only, no toggle, no nav, no second
   action competing with "Open dashboard". Other pages get logo, theme
   toggle and the one dashboard action. */
export default function SiteNav({ dashboardLabel = "Open dashboard", minimal = false }: { dashboardLabel?: string; minimal?: boolean }) {
  return (
    <header className={`site-nav${minimal ? " minimal-nav" : ""}`}>
      <div className="nav-inner">
        <a className="brand" href="/" aria-label="Payink on Ink home">
          <img className="logo" src="/logo-mono-black.png" alt="payink" />
        </a>
        {!minimal && (
          <div className="nav-actions">
            <ThemeToggle />
            <a className="btn btn-nav" href="/dashboard">{dashboardLabel}</a>
          </div>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <span>Payink on Ink. Payment links, beautifully simple.</span>
      <span>Ink Sepolia testnet only. No real funds. Payink never holds your funds.</span>
      <span>Aggregate testnet analytics only, kept 90 days. No memos, recipients, keys or wallet profiles. <a href="/privacy">Privacy</a></span>
    </footer>
  );
}
