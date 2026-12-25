import ThemeToggle from "./ThemeToggle";

export default function SiteNav({ dashboardLabel = "Open dashboard", minimal = false }: { dashboardLabel?: string; minimal?: boolean }) {
  return (
    <header className={`site-nav${minimal ? " minimal-nav" : ""}`}>
      <div className="nav-inner">
        <a className="brand" href="/" aria-label="Payink on Ink home">
          <img className="logo" src="/logo-mono-black.png" alt="payink" />
        </a>
        {!minimal && (
          <nav className="nav-links" aria-label="Primary">
            <a href="/#private">Private</a>
            <a href="/#how">How it works</a>
            <a href="/#create">Create</a>
          </nav>
        )}
        <div className="nav-actions">
          <ThemeToggle />
          <a className="btn btn-nav" href="/dashboard">{dashboardLabel}</a>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <span>Payink on Ink. Payment links, beautifully simple.</span>
      <span>Ink Sepolia testnet only. No real funds. Payink never holds your funds.</span>
    </footer>
  );
}
