// Human-readable wallet/payment errors. Raw provider errors are technical,
// multi-line and often alarming; map the common ones to a clear next step
// and keep a short fallback for the rest.

export type FriendlyError = { message: string; kind: string };

function codeOf(e: unknown): number | string | undefined {
  if (!e || typeof e !== "object") return undefined;
  const err = e as { code?: number | string; cause?: { code?: number | string } };
  return err.code ?? err.cause?.code;
}

function textOf(e: unknown): string {
  if (e instanceof Error) return `${e.name} ${e.message}`;
  return String(e ?? "");
}

export function friendlyWalletError(e: unknown): FriendlyError {
  const code = codeOf(e);
  const text = textOf(e).toLowerCase();

  if (code === 4001 || /user rejected|user denied|rejected the request/.test(text)) {
    return { kind: "rejected", message: "You declined in your wallet. Nothing was sent. Tap pay to try again." };
  }
  if (code === -32002 || /already pending|request already/.test(text)) {
    return { kind: "pending", message: "Your wallet already has a request open. Approve or dismiss it there, then try again." };
  }
  if (/announcement reverted/.test(text)) {
    return {
      kind: "reverted",
      message: "The private announcement reverted on Ink Sepolia, so the recipient cannot find this payment yet. Retry the announcement.",
    };
  }
  if (/payment reverted|transaction reverted|execution reverted/.test(text)) {
    return {
      kind: "reverted",
      message: "This payment reverted on Ink Sepolia. No funds moved, and no receipt was stored. You can try paying again.",
    };
  }
  if (/insufficient funds|insufficient balance|exceeds balance/.test(text)) {
    return {
      kind: "insufficient",
      message: "Not enough test ETH for the amount plus gas. Top up from the Ink faucet, then try again.",
    };
  }
  if (code === 4902 || /unrecognized chain|chain.*not.*added/.test(text)) {
    return { kind: "chain", message: "Ink Sepolia is not in your wallet yet. Approve adding it when your wallet asks." };
  }
  if (/wrong network|chain mismatch|chain id/.test(text)) {
    return { kind: "chain", message: "Your wallet is on the wrong network. Switch to Ink Sepolia and try again." };
  }
  if (/nonce|replacement transaction underpriced/.test(text)) {
    return { kind: "nonce", message: "A previous transaction is still pending in your wallet. Wait for it to finish, then try again." };
  }
  if (/timeout|timed out|network error|failed to fetch|econnreset/.test(text)) {
    return {
      kind: "network",
      message: "The network did not respond. Check your connection and whether the payment landed before paying again.",
    };
  }
  if (/no wallet|no injected|window\.ethereum/.test(text)) {
    return { kind: "no-wallet", message: "No wallet found in this browser. Open this link in your wallet app, or install a browser wallet." };
  }
  const firstLine = textOf(e).split("\n")[0].replace(/^(Error|UserRejectedRequestError):\s*/i, "").trim();
  return {
    kind: "unknown",
    message: firstLine && firstLine.length <= 160 ? firstLine : "Something went wrong. Nothing was sent. Try again.",
  };
}
