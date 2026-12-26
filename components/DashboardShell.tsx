"use client";
import { useEffect, useState, type ReactNode } from "react";
import ThemeToggle from "./ThemeToggle";
import { GridIcon, LinkIcon, LockIcon, ReceiptIcon, HomeIcon, PlusIcon } from "./icons";

/* The dashboard's single navigation system. Desktop: one slim sidebar.
   Mobile: one floating bottom nav with Create raised in the centre.
   No quick-action rows, no duplicate New link buttons, no second nav. */
export default function DashboardShell({
  active,
  children,
}: {
  active: "overview" | "create";
  children: ReactNode;
}) {
  const [privateOn, setPrivateOn] = useState(false);

  useEffect(() => {
    try {
      setPrivateOn(Boolean(localStorage.getItem("payink-meta")));
    } catch { /* corrupted storage reads as off */ }
  }, []);

  return (
    <div className="dash">
      <aside className="sidebar slim">
        <a href="/dashboard" aria-label="Payink on Ink dashboard"><img className="logo" src="/logo-mono-black.png" alt="payink" /></a>
        <a className={`side-item${active === "overview" ? " active" : ""}`} href="/dashboard" aria-current={active === "overview" ? "page" : undefined}><GridIcon /> Overview</a>
        <a className="side-item" href="/dashboard#links"><LinkIcon /> Payment links</a>
        <a className={`side-item${active === "create" ? " active" : ""}`} href="/dashboard/create" aria-current={active === "create" ? "page" : undefined}><PlusIcon /> Create</a>
        <a className="side-item" href="/dashboard#recent"><LockIcon /> Private inbox</a>
        <a className="side-item" href="/dashboard#recent"><ReceiptIcon /> Receipts</a>
        <div className="spacer" />
        <p className="private-line"><LockIcon /> {privateOn ? "Private receiving on" : "Private receiving off"}</p>
        <ThemeToggle />
      </aside>

      <div>
        <div className="dash-topbar">
          <a className="brand" href="/dashboard" aria-label="Payink on Ink dashboard"><img className="logo" src="/logo-mono-black.png" alt="payink" /></a>
          <div className="spacer" />
          <ThemeToggle />
        </div>
        {children}
      </div>

      <nav className="bottom-nav" aria-label="Dashboard">
        <a className={active === "overview" ? "active" : undefined} href="/dashboard" aria-current={active === "overview" ? "page" : undefined}><HomeIcon /> Home</a>
        <a href="/dashboard#links"><LinkIcon /> Links</a>
        <a className={`bottom-create${active === "create" ? " active" : ""}`} href="/dashboard/create" aria-label="Create a payment link" aria-current={active === "create" ? "page" : undefined}>
          <span className="bottom-create-disc"><PlusIcon /></span>
          Create
        </a>
        <a href="/dashboard#recent"><LockIcon /> Inbox</a>
        <a href="/dashboard#recent"><ReceiptIcon /> Receipts</a>
      </nav>
    </div>
  );
}
