"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatEther, type Address, type Hex } from "viem";
import {
  amountToWei, assetSymbol, decodePayload, deriveStealthAddress, encodePayload,
  announcerAbi, erc20Abi, ERC5564_ANNOUNCER, TOKEN, INK_SEPOLIA, shortAddr,
  validateLink, type PaymentLink, type Receipt,
} from "../lib/payink";
import { decryptLink, expiryLabel, isExpired, keyFromHash, type StoredLink } from "../lib/shortlink";
import { friendlyWalletError } from "../lib/errors";
import {
  authorizedAccount, connectWallet, currentChainId, ensureInkSepolia, FAUCET_URL,
  injectedWallet, mobileWalletLinks, onWalletChange, publicClient, walletClient, walletName,
} from "../lib/wallet";
import SiteNav, { SiteFooter } from "./SiteNav";
import { LockIcon, CheckIcon } from "./icons";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; link: PaymentLink }
  | { kind: "not-found" }
  | { kind: "expired" }
  | { kind: "bad-key" }
  | { kind: "invalid"; message: string };

type Step = "idle" | "connecting" | "confirming" | "settling" | "announcing" | "announce-failed" | "done";

const STEP_LABELS: Record<Exclude<Step, "idle" | "announce-failed" | "done">, string> = {
  connecting: "Connecting wallet",
  confirming: "Confirm in your wallet",
  settling: "Waiting for Ink Sepolia",
  announcing: "Announcing privately",
};

function savedReceipts(): Receipt[] {
  try { return JSON.parse(localStorage.getItem("payink-receipts") || "[]"); } catch { return []; }
}
function storeReceipt(receipt: Receipt) {
  const rest = savedReceipts().filter((r) => r.txHash !== receipt.txHash);
  localStorage.setItem("payink-receipts", JSON.stringify([receipt, ...rest].slice(0, 50)));
}

export default function PayExperience({ shortId }: { shortId?: string }) {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState("");
  const [account, setAccount] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [hasWallet, setHasWallet] = useState<boolean | null>(null);
  const [alreadyPaid, setAlreadyPaid] = useState<Receipt | null>(null);
  const [pendingReceipt, setPendingReceipt] = useState<Receipt | null>(null);
  const [copied, setCopied] = useState(false);
  const busyRef = useRef(false);

  const link = load.kind === "ready" ? load.link : null;
  const busy = step !== "idle" && step !== "announce-failed" && step !== "done";

  // ---- load the payment details (short id via API, or legacy fragment) ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let parsed: PaymentLink;
        if (shortId) {
          const key = keyFromHash(location.hash);
          if (!key) { if (!cancelled) setLoad({ kind: "bad-key" }); return; }
          const res = await fetch(`/api/links/${shortId}`, { cache: "no-store" });
          if (res.status === 404) { if (!cancelled) setLoad({ kind: "not-found" }); return; }
          if (res.status === 410) { if (!cancelled) setLoad({ kind: "expired" }); return; }
          if (!res.ok) throw new Error("Could not load this link. Check your connection and reload.");
          const { record } = (await res.json()) as { record: StoredLink };
          try {
            parsed = await decryptLink(shortId, record, key);
          } catch {
            if (!cancelled) setLoad({ kind: "bad-key" });
            return;
          }
        } else {
          const raw = location.hash.slice(1);
          if (!raw) throw new Error("This link is missing its payment details.");
          parsed = decodePayload<PaymentLink>(raw);
        }
        const invalid = validateLink(parsed);
        if (invalid) { if (!cancelled) setLoad({ kind: "invalid", message: invalid }); return; }
        if (isExpired(parsed.expiresAt)) { if (!cancelled) setLoad({ kind: "expired" }); return; }
        if (!cancelled) {
          setLoad({ kind: "ready", link: parsed });
          setAlreadyPaid(savedReceipts().find((r) => r.linkId === parsed.id) || null);
        }
      } catch (e) {
        if (!cancelled) setLoad({ kind: "invalid", message: e instanceof Error ? e.message : "Invalid link." });
      }
    })();
    return () => { cancelled = true; };
  }, [shortId]);

  // ---- wallet presence / account / chain tracking ----
  const refreshWallet = useCallback(async () => {
    setHasWallet(Boolean(injectedWallet()));
    setAccount(await authorizedAccount());
    setChainId(await currentChainId());
  }, []);

  useEffect(() => {
    refreshWallet();
    return onWalletChange(refreshWallet);
  }, [refreshWallet]);

  useEffect(() => {
    if (!account) { setBalance(null); return; }
    let cancelled = false;
    publicClient.getBalance({ address: account })
      .then((b) => { if (!cancelled) setBalance(b); })
      .catch(() => { if (!cancelled) setBalance(null); });
    return () => { cancelled = true; };
  }, [account, step]);

  const wrongNetwork = chainId !== null && chainId !== INK_SEPOLIA.id;
  const neededWei = link && link.asset === "ETH" ? amountToWei(link) : null;
  // Leave headroom for gas on top of the amount itself.
  const insufficient = Boolean(
    neededWei !== null && balance !== null && balance <= neededWei,
  );

  async function announce(receipt: Receipt, from: Address): Promise<Hex> {
    const wc = walletClient();
    const hash = await wc.writeContract({
      account: from, address: ERC5564_ANNOUNCER, abi: announcerAbi, functionName: "announce",
      args: [1n, receipt.stealthAddress!, receipt.ephemeralPubKey!, `0x${(receipt.viewTag ?? 0).toString(16).padStart(2, "0")}`],
    } as never);
    await publicClient.waitForTransactionReceipt({ hash });
    return hash;
  }

  function finish(receipt: Receipt) {
    storeReceipt(receipt);
    setStep("done");
    location.replace(`/receipt#${encodePayload(receipt)}`);
  }

  async function retryAnnounce() {
    if (!pendingReceipt || busyRef.current) return;
    busyRef.current = true;
    setError("");
    try {
      setStep("announcing");
      const from = account || (await connectWallet());
      setAccount(from);
      const announceTxHash = await announce(pendingReceipt, from);
      finish({ ...pendingReceipt, announceTxHash });
    } catch (e) {
      setStep("announce-failed");
      setError(friendlyWalletError(e).message);
    } finally {
      busyRef.current = false;
    }
  }

  async function pay() {
    if (!link || busyRef.current) return;
    busyRef.current = true;
    setError("");
    try {
      setStep("connecting");
      const from = await connectWallet();
      setAccount(from);
      setChainId(INK_SEPOLIA.id);

      const isPrivate = Boolean(link.metaAddress);
      const stealth = isPrivate ? deriveStealthAddress(link.metaAddress!) : null;
      const to = stealth ? stealth.stealthAddress : link.recipient!;
      const value = amountToWei(link);

      // Pre-flight: catch an empty wallet before the wallet popup does.
      if (link.asset === "ETH") {
        const bal = await publicClient.getBalance({ address: from }).catch(() => null);
        if (bal !== null && bal <= value) {
          throw new Error("insufficient funds for amount plus gas");
        }
      }

      setStep("confirming");
      const wc = walletClient();
      const txHash = link.asset === "ETH"
        ? await wc.sendTransaction({ account: from, to, value } as never)
        : await wc.writeContract({ account: from, address: TOKEN!.address, abi: erc20Abi, functionName: "transfer", args: [to, value] } as never);

      setStep("settling");
      await publicClient.waitForTransactionReceipt({ hash: txHash });

      const receipt: Receipt = {
        v: 1, linkId: link.id, amount: link.amount, asset: assetSymbol(link), memo: link.memo,
        txHash, privateRecipient: isPrivate, stealthAddress: stealth?.stealthAddress,
        ephemeralPubKey: stealth?.ephemeralPubKey, viewTag: stealth?.viewTag,
        paidAt: Date.now(), chainId: INK_SEPOLIA.id,
      };

      if (stealth) {
        setStep("announcing");
        try {
          receipt.announceTxHash = await announce(receipt, from);
        } catch {
          // The money moved; only the private announcement is missing. Keep
          // the receipt (with retry data) instead of pretending all is well.
          storeReceipt(receipt);
          setPendingReceipt(receipt);
          setStep("announce-failed");
          return;
        }
      }
      finish(receipt);
    } catch (e) {
      setStep("idle");
      setError(friendlyWalletError(e).message);
    } finally {
      busyRef.current = false;
    }
  }

  async function switchNetwork() {
    setError("");
    try {
      await ensureInkSepolia();
      await refreshWallet();
    } catch (e) {
      setError(friendlyWalletError(e).message);
    }
  }

  // ---- non-ready states ----
  if (load.kind === "loading") {
    return (<><SiteNav /><main className="center" aria-busy="true">
      <section className="card pay-card skeleton-card">
        <div className="skeleton" style={{ width: "38%", height: 14 }} />
        <div className="skeleton" style={{ width: "62%", height: 52, marginTop: 24 }} />
        <div className="skeleton" style={{ width: "80%", height: 16, marginTop: 16 }} />
        <div className="skeleton" style={{ width: "100%", height: 56, marginTop: 32, borderRadius: 999 }} />
        <p className="muted small" role="status" style={{ marginTop: 16 }}>Loading payment…</p>
      </section>
    </main><SiteFooter /></>);
  }
  if (load.kind !== "ready") {
    const copy = {
      "not-found": ["Link not found", "This payment link does not exist. It may have been mistyped, or created on a different deployment."],
      expired: ["Link expired", "This payment link has expired. Ask the sender for a fresh Payink on Ink link."],
      "bad-key": ["Link incomplete", "The key after #k= is missing or wrong, so the payment details cannot be opened. Copy the full link exactly as it was shared."],
      invalid: ["Link problem", load.kind === "invalid" ? load.message : ""],
    }[load.kind];
    return (<><SiteNav /><main className="center">
      <section className="card pay-card">
        <h2>{copy[0]}</h2>
        <p className="muted" style={{ marginTop: 12 }}>{copy[1]}</p>
        <a className="btn ghost" style={{ marginTop: 24 }} href="/dashboard/create">Create your own link</a>
      </section>
    </main><SiteFooter /></>);
  }

  const isPrivate = Boolean(link!.metaAddress);
  const symbol = assetSymbol(link!);
  const expires = expiryLabel(link!.expiresAt);
  const stepIndex = step === "connecting" ? 0 : step === "confirming" ? 1 : step === "settling" ? 2 : step === "announcing" ? 3 : -1;

  return (<><SiteNav /><main className="center">
    <section className="card pay-card" aria-label="Payment request">
      <p className="eyebrow">Payment request{expires ? ` · ${expires}` : ""}</p>
      <div className="amount">{link!.amount} {symbol}</div>
      <p className="memo">{link!.memo || "Payment request"} · Ink Sepolia testnet</p>
      <p className="recipient-line">
        {isPrivate ? <><LockIcon /> Private recipient</> : <>To {shortAddr(link!.recipient!)}</>}
      </p>

      <div style={{ marginTop: 24 }}>
        <div className="detail"><span>Network</span><span>Ink Sepolia (testnet)</span></div>
        <div className="detail"><span>Gas</span><span>Paid in test ETH by your wallet</span></div>
        <div className="detail"><span>Custody</span><span>Straight to the recipient. Payink never holds it.</span></div>
        {account && (
          <div className="detail">
            <span>Paying from</span>
            <span>{shortAddr(account)}{balance !== null ? ` · ${Number(formatEther(balance)).toFixed(4)} ETH` : ""}</span>
          </div>
        )}
      </div>

      <div className="honest">{isPrivate
        ? "The recipient's address stays private. Your wallet, the amount and the time are public on Ink."
        : "Your wallet, the recipient, the amount and the time are public on Ink."}</div>

      {alreadyPaid && step === "idle" && (
        <div className="notice" role="status">
          <CheckIcon /> You already paid this link on {new Date(alreadyPaid.paidAt).toLocaleDateString("en-GB")}.{" "}
          <a href={`/receipt#${encodePayload(alreadyPaid)}`}>View receipt</a>
        </div>
      )}

      {busy && (
        <ol className="steps" aria-label="Payment progress">
          {(Object.keys(STEP_LABELS) as (keyof typeof STEP_LABELS)[])
            .filter((s) => isPrivate || s !== "announcing")
            .map((s, i) => (
              <li key={s} className={i < stepIndex ? "done" : i === stepIndex ? "current" : ""} aria-current={i === stepIndex ? "step" : undefined}>
                {STEP_LABELS[s]}
              </li>
            ))}
        </ol>
      )}
      <p className="sr-only" role="status">{busy ? STEP_LABELS[step as keyof typeof STEP_LABELS] : ""}</p>

      {step === "announce-failed" && pendingReceipt ? (
        <div className="notice warn" role="alert">
          <strong>Paid, but the private announcement did not go through.</strong>
          <p style={{ marginTop: 8 }}>
            Your payment landed at a fresh private address. The recipient needs the
            announcement to find it, so retry it now, or continue and share the receipt.
          </p>
          {error && <p className="error" style={{ marginTop: 8 }}>{error}</p>}
          <div className="share-row">
            <button className="btn btn-small" onClick={retryAnnounce}>Retry announcement</button>
            <button className="btn ghost btn-small" onClick={() => finish(pendingReceipt)}>Continue to receipt</button>
          </div>
        </div>
      ) : hasWallet === false ? (
        <div className="wallet-missing">
          <p className="muted small" role="status">
            No wallet in this browser. Open this link inside your wallet app to pay:
          </p>
          <div className="share-row">
            {mobileWalletLinks(typeof location !== "undefined" ? location.href : "").map((w) => (
              <a key={w.name} className="btn ghost btn-small" href={w.href}>{w.name}</a>
            ))}
            <button
              className="btn ghost btn-small"
              onClick={async () => { await navigator.clipboard.writeText(location.href); setCopied(true); }}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
      ) : (
        <>
          {wrongNetwork && step === "idle" && (
            <div className="notice warn" role="alert">
              {walletName()} is on the wrong network.{" "}
              <button className="link-button" onClick={switchNetwork}>Switch to Ink Sepolia</button>
            </div>
          )}
          {insufficient && step === "idle" && (
            <div className="notice warn" role="alert">
              This wallet does not hold enough test ETH for {link!.amount} {symbol} plus gas.{" "}
              <a href={FAUCET_URL} target="_blank" rel="noreferrer">Get test ETH from the Ink faucet</a>, then reload.
            </div>
          )}
          {error && <p className="error" role="alert" style={{ marginBottom: 12 }}>{error}</p>}
          <div className="pay-cta">
          <button className="btn full" disabled={busy} onClick={pay} aria-busy={busy}>
            {busy
              ? `${STEP_LABELS[step as keyof typeof STEP_LABELS]}…`
              : alreadyPaid
                ? `Pay again · ${link!.amount} ${symbol}`
                : `Pay ${link!.amount} ${symbol}`}
          </button>
          </div>
        </>
      )}
      <p className="caption" style={{ textAlign: "center", marginTop: 12 }}>
        Testnet only. No real funds move. You approve every step in {walletName()}.
      </p>
    </section>
  </main><SiteFooter /></>);
}
