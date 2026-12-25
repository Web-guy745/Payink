"use client";
import { useEffect, useState } from "react";
import { decodePayload, validateLink, amountToWei, assetSymbol, deriveStealthAddress, announcerAbi, erc20Abi, ERC5564_ANNOUNCER, TOKEN, INK_SEPOLIA, shortAddr, type PaymentLink, type Receipt } from "../../lib/payink";
import { connectWallet, walletClient, publicClient } from "../../lib/wallet";
import { encodePayload } from "../../lib/payink";
import SiteNav, { SiteFooter } from "../../components/SiteNav";
import { LockIcon } from "../../components/icons";

export default function PayPage() {
  const [link, setLink] = useState<PaymentLink | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useState("");

  useEffect(() => {
    try {
      const raw = location.hash.slice(1);
      if (!raw) throw new Error("This link is missing its payment details.");
      const parsed = decodePayload<PaymentLink>(raw);
      const err = validateLink(parsed);
      if (err) throw new Error(err);
      setLink(parsed);
    } catch (e) { setError(e instanceof Error ? e.message : "Invalid link."); }
  }, []);

  async function pay() {
    if (!link) return;
    setBusy(true); setError("");
    try {
      setStatus("Connecting wallet…");
      const from = await connectWallet(); setAccount(from);
      const wc = walletClient();
      const isPrivate = Boolean(link.metaAddress);
      const stealth = isPrivate ? deriveStealthAddress(link.metaAddress!) : null;
      const to = stealth ? stealth.stealthAddress : link.recipient!;
      setStatus("Confirm in your wallet…");
      const value = amountToWei(link);
      const txHash = link.asset === "ETH"
        ? await wc.sendTransaction({ account: from, to, value } as never)
        : await wc.writeContract({ account: from, address: TOKEN!.address, abi: erc20Abi, functionName: "transfer", args: [to, value] } as never);
      setStatus("Waiting for confirmation on Ink Sepolia…");
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      let announceTxHash: Receipt["announceTxHash"];
      if (stealth) {
        setStatus("Announcing privately so the recipient can find it…");
        try {
          announceTxHash = await wc.writeContract({
            account: from, address: ERC5564_ANNOUNCER, abi: announcerAbi, functionName: "announce",
            args: [1n, stealth.stealthAddress, stealth.ephemeralPubKey, `0x${stealth.viewTag.toString(16).padStart(2, "0")}`],
          } as never);
          await publicClient.waitForTransactionReceipt({ hash: announceTxHash });
        } catch { setStatus("Paid. Announcement skipped or rejected — share the receipt with the recipient."); }
      }
      const receipt: Receipt = {
        v: 1, linkId: link.id, amount: link.amount, asset: assetSymbol(link), memo: link.memo,
        txHash, privateRecipient: isPrivate, stealthAddress: stealth?.stealthAddress,
        announceTxHash, paidAt: Date.now(), chainId: INK_SEPOLIA.id,
      };
      const saved = JSON.parse(localStorage.getItem("payink-receipts") || "[]");
      saved.unshift(receipt); localStorage.setItem("payink-receipts", JSON.stringify(saved.slice(0, 50)));
      location.href = `/receipt#${encodePayload(receipt)}`;
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : "Payment failed.");
      setStatus("");
    } finally { setBusy(false); }
  }

  if (error && !link) return (<><SiteNav /><main className="center"><section className="card pay-card"><h2>Link problem</h2><p className="error" style={{ marginTop: 12 }}>{error}</p><p className="muted small" style={{ marginTop: 12 }}>Ask the sender for a fresh Payink on Ink link.</p></section></main><SiteFooter /></>);
  if (!link) return (<><SiteNav /><main className="center"><p className="muted">Loading payment…</p></main><SiteFooter /></>);
  const isPrivate = Boolean(link.metaAddress);
  return (<><SiteNav /><main className="center">
    <section className="card pay-card">
      <p className="eyebrow">Payment request</p>
      <div className="amount">{link.amount} {assetSymbol(link)}</div>
      <p className="memo">{link.memo || "Payment request"} · Ink Sepolia testnet</p>
      <p className="recipient-line">{isPrivate ? <><LockIcon /> Private recipient</> : `To ${shortAddr(link.recipient!)}`}</p>
      <div style={{ marginTop: 24 }}>
        <div className="detail"><span>Network</span><span>Ink Sepolia (testnet)</span></div>
        <div className="detail"><span>Gas</span><span>Paid in test ETH by your wallet</span></div>
        <div className="detail"><span>Custody</span><span>Straight to the recipient. Payink never holds it.</span></div>
        {account && <div className="detail"><span>Paying from</span><span>{shortAddr(account)}</span></div>}
      </div>
      <div className="honest">{isPrivate
        ? "The recipient's address stays private. Your wallet, the amount and the time are public on Ink."
        : "Your wallet, the recipient, the amount and the time are public on Ink."}</div>
      {status && <p className="muted small" role="status" style={{ marginBottom: 12 }}>{status}</p>}
      {error && <p className="error" role="alert" style={{ marginBottom: 12 }}>{error}</p>}
      <button className="btn full" disabled={busy} onClick={pay}>{busy ? "Working…" : `Pay ${link.amount} ${assetSymbol(link)}`}</button>
      <p className="caption" style={{ textAlign: "center", marginTop: 12 }}>Testnet only. No real funds move.</p>
    </section>
  </main><SiteFooter /></>);
}
