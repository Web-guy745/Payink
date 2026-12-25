"use client";
import { useEffect, useState } from "react";
import { decodePayload, explorerTx, shortAddr, type Receipt } from "../../lib/payink";
import SiteNav, { SiteFooter } from "../../components/SiteNav";

export default function ReceiptPage() {
  const [r, setR] = useState<Receipt | null>(null);
  const [reveal, setReveal] = useState(false);
  useEffect(() => { try { setR(decodePayload<Receipt>(location.hash.slice(1))); } catch { /* invalid */ } }, []);
  if (!r) return (<><SiteNav /><main className="center"><section className="card pay-card"><h2>Receipt not found</h2><p className="muted small" style={{ marginTop: 8 }}>This receipt link is incomplete.</p></section></main><SiteFooter /></>);
  return (<><SiteNav /><main className="center"><section className="card pay-card receipt-card">
    <img className="guardian" src="/guardian-success.png" alt="Guardian celebrating" />
    <h2>Paid. Verified on Ink.</h2>
    <div className="amount">{r.amount} {r.asset}</div>
    <p className="muted">{r.privateRecipient ? "Paid to a private recipient" : "Payment complete"} · {new Date(r.paidAt).toLocaleString()}</p>
    {r.memo && <p className="small" style={{ marginTop: 8 }}>{r.memo}</p>}
    <div className="details">
      <div className="detail"><span>Network</span><span>Ink Sepolia (testnet)</span></div>
      <div className="detail"><span>Transaction</span><span>{shortAddr(r.txHash)}</span></div>
      {r.announceTxHash && <div className="detail"><span>Private announcement</span><span>{shortAddr(r.announceTxHash)}</span></div>}
    </div>
    {!reveal
      ? <button className="btn ghost" style={{ marginTop: 24 }} onClick={() => setReveal(true)}>Reveal transaction</button>
      : <a className="btn" style={{ marginTop: 24 }} href={explorerTx(r.txHash)} target="_blank" rel="noreferrer">View on Ink Sepolia explorer</a>}
  </section></main><SiteFooter /></>);
}
