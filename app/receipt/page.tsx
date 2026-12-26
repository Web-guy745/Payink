"use client";
import { useEffect, useState } from "react";
import { decodePayload, encodePayload, explorerTx, shortAddr, announcerAbi, ERC5564_ANNOUNCER, type Receipt } from "../../lib/payink";
import { friendlyWalletError } from "../../lib/errors";
import {
  assertTxSuccess, clearPending, receiptToPending, savePending, type TxStatus,
} from "../../lib/pending";
import { connectWallet, publicClient, walletClient } from "../../lib/wallet";
import SiteNav, { SiteFooter } from "../../components/SiteNav";
import PageView from "../../components/PageView";

export default function ReceiptPage() {
  const [r, setR] = useState<Receipt | null>(null);
  const [reveal, setReveal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
  const [error, setError] = useState("");
  // A receipt in the URL is a claim, not proof: verify both transactions
  // on Ink Sepolia before calling anything paid. Null means unknown.
  const [paymentStatus, setPaymentStatus] = useState<TxStatus | null>(null);
  const [announceStatus, setAnnounceStatus] = useState<TxStatus | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => { try { setR(decodePayload<Receipt>(location.hash.slice(1))); } catch { /* invalid */ } }, []);

  useEffect(() => {
    if (!r) return;
    let cancelled = false;
    (async () => {
      try {
        const settled = await publicClient.getTransactionReceipt({ hash: r.txHash });
        if (!cancelled) setPaymentStatus(settled.status);
      } catch { /* not found or RPC unreachable: stays unknown */ }
      if (r.announceTxHash) {
        try {
          const settled = await publicClient.getTransactionReceipt({ hash: r.announceTxHash });
          if (!cancelled) setAnnounceStatus(settled.status);
        } catch { /* unknown */ }
      }
      if (!cancelled) setChecked(true);
    })();
    return () => { cancelled = true; };
  }, [r?.txHash, r?.announceTxHash]);

  if (!r) return (<><SiteNav /><main className="center"><section className="card pay-card"><h2>Receipt not found</h2><p className="muted small" style={{ marginTop: 8 }}>This receipt link is incomplete. Copy the full link, including everything after the #.</p><a className="btn ghost" style={{ marginTop: 24 }} href="/dashboard">Go to dashboard</a></section></main><SiteFooter /></>);

  const reverted = paymentStatus === "reverted";
  const verified = paymentStatus === "success";
  const announceReverted = Boolean(r.announceTxHash) && announceStatus === "reverted";
  const needsAnnounce = r.privateRecipient && (!r.announceTxHash || announceReverted)
    && r.stealthAddress && r.ephemeralPubKey && !reverted;

  async function retryAnnounce() {
    if (!r || announcing) return;
    setAnnouncing(true);
    setError("");
    try {
      const from = await connectWallet();
      const wc = walletClient();
      const hash = await wc.writeContract({
        account: from, address: ERC5564_ANNOUNCER, abi: announcerAbi, functionName: "announce",
        args: [1n, r.stealthAddress!, r.ephemeralPubKey!, `0x${(r.viewTag ?? 0).toString(16).padStart(2, "0")}`],
      } as never);
      // Persist before waiting, so a tab close here still resumes.
      savePending(localStorage, { ...receiptToPending(r), announceTxHash: hash });
      const settled = await publicClient.waitForTransactionReceipt({ hash });
      assertTxSuccess(settled.status, "announcement");
      const updated = { ...r, announceTxHash: hash };
      setR(updated);
      try {
        const saved = JSON.parse(localStorage.getItem("payink-receipts") || "[]") as Receipt[];
        localStorage.setItem("payink-receipts", JSON.stringify(saved.map((s) => (s.txHash === r.txHash ? updated : s))));
      } catch { /* storage unavailable */ }
      clearPending(localStorage, r.txHash);
      location.replace(`/receipt#${encodePayload(updated)}`);
    } catch (e) {
      setError(friendlyWalletError(e).message);
    } finally {
      setAnnouncing(false);
    }
  }

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title: "Payink on Ink receipt", url: location.href }); return; }
      catch { return; }
    }
    await navigator.clipboard.writeText(location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (<><SiteNav /><PageView route="receipt" /><main className="center"><section className="card pay-card receipt-card">
    {!reverted && <img className="guardian" src="/guardian-success.png" alt="Guardian celebrating" />}
    <h2>{reverted
      ? "Payment reverted."
      : verified
        ? "Paid. Verified on Ink."
        : checked
          ? "Receipt not verified yet."
          : "Checking on Ink…"}</h2>
    <div className="amount">{r.amount} {r.asset}</div>
    <p className="muted">{reverted
      ? "This transaction reverted on Ink Sepolia. No funds moved."
      : verified
        ? `${r.privateRecipient ? "Paid to a private recipient" : "Payment complete"} · ${new Date(r.paidAt).toLocaleString()}`
        : "We could not confirm this transaction on Ink Sepolia yet. Check the explorer before relying on this receipt."}</p>
    {r.memo && <p className="small" style={{ marginTop: 8 }}>{r.memo}</p>}
    <div className="details">
      <div className="detail"><span>Network</span><span>Ink Sepolia (testnet)</span></div>
      <div className="detail"><span>Transaction</span><span>{shortAddr(r.txHash)}{reverted ? " · reverted" : verified ? " · success" : ""}</span></div>
      {r.announceTxHash && <div className="detail"><span>Private announcement</span><span>{shortAddr(r.announceTxHash)}{announceReverted ? " · reverted" : announceStatus === "success" ? " · success" : ""}</span></div>}
    </div>

    {needsAnnounce && (
      <div className="notice warn" role="alert" style={{ textAlign: "start", marginTop: 24 }}>
        <strong>Private announcement missing.</strong>
        <p style={{ marginTop: 8 }}>{announceReverted
          ? "The announcement transaction reverted, so the recipient cannot find this payment yet. Retry it from the paying wallet."
          : "The payment landed, but the recipient cannot find it until the announcement is posted. Retry it from the paying wallet."}</p>
        {error && <p className="error" style={{ marginTop: 8 }}>{error}</p>}
        <button className="btn btn-small" style={{ marginTop: 12 }} onClick={retryAnnounce} disabled={announcing} aria-busy={announcing}>
          {announcing ? "Announcing…" : "Retry announcement"}
        </button>
      </div>
    )}

    <div className="share-row" style={{ justifyContent: "center", marginTop: 24 }}>
      {!reveal
        ? <button className="btn ghost" onClick={() => setReveal(true)}>Reveal transaction</button>
        : <a className="btn" href={explorerTx(r.txHash)} target="_blank" rel="noreferrer">View on Ink Sepolia explorer</a>}
      <button className="btn ghost" onClick={share}>{copied ? "Copied" : "Share receipt"}</button>
      <a className="btn ghost" href="/dashboard">Dashboard</a>
    </div>
    <p className="caption" style={{ marginTop: 16 }}>Testnet receipt. No real funds moved.</p>
  </section></main><SiteFooter /></>);
}
