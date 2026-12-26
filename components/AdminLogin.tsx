"use client";
import { useState } from "react";

export default function AdminLogin({ configured }: { configured: boolean }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Could not sign in.");
        return;
      }
      location.reload();
    } catch {
      setError("Could not sign in. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center">
      <section className="card pay-card admin-login" aria-label="Admin sign in">
        <p className="eyebrow">Payink on Ink</p>
        <h2>Testnet analytics</h2>
        {configured ? (
          <form onSubmit={submit} className="admin-form">
            <label htmlFor="admin-password">Admin password</label>
            <input
              id="admin-password" type="password" autoComplete="current-password"
              value={password} onChange={(e) => setPassword(e.target.value)} required
            />
            {error && <p className="field-error" role="alert">{error}</p>}
            <button className="btn full" type="submit" disabled={busy}>
              {busy ? "Checking…" : "Open dashboard"}
            </button>
            <p className="caption">
              The password is the PAYINK_ADMIN_PASSWORD value in the Vercel
              project settings. It is never shown in the app or the repo.
            </p>
          </form>
        ) : (
          <p className="muted" style={{ marginTop: 12 }}>
            Admin access is not configured yet. Set PAYINK_ADMIN_PASSWORD in
            the Vercel project environment variables, then redeploy.
          </p>
        )}
      </section>
    </main>
  );
}
