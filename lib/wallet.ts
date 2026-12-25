import { createPublicClient, createWalletClient, custom, http, type Address } from "viem";
import { INK_SEPOLIA } from "./payink";

export const publicClient = createPublicClient({ chain: INK_SEPOLIA as never, transport: http() });

export type InjectedProvider = {
  request: (a: { method: string; params?: unknown }) => Promise<unknown>;
  on?: (event: string, handler: (...args: never[]) => void) => void;
  removeListener?: (event: string, handler: (...args: never[]) => void) => void;
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isRainbow?: boolean;
};

declare global {
  interface Window {
    ethereum?: InjectedProvider;
  }
}

export function injectedWallet(): InjectedProvider | null {
  if (typeof window === "undefined") return null;
  return window.ethereum ?? null;
}

export function walletName(): string {
  const eth = injectedWallet();
  if (!eth) return "wallet";
  if (eth.isMetaMask) return "MetaMask";
  if (eth.isCoinbaseWallet) return "Coinbase Wallet";
  if (eth.isRainbow) return "Rainbow";
  return "your wallet";
}

export async function connectWallet(): Promise<Address> {
  const eth = injectedWallet();
  if (!eth) throw new Error("No wallet found. Install a browser wallet, then reload.");
  const accounts = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
  if (!accounts?.[0]) throw new Error("No account returned by wallet.");
  await ensureInkSepolia();
  return accounts[0];
}

/** Account already authorised for this site, without prompting. */
export async function authorizedAccount(): Promise<Address | null> {
  const eth = injectedWallet();
  if (!eth) return null;
  try {
    const accounts = (await eth.request({ method: "eth_accounts" })) as Address[];
    return accounts?.[0] ?? null;
  } catch {
    return null;
  }
}

export async function currentChainId(): Promise<number | null> {
  const eth = injectedWallet();
  if (!eth) return null;
  try {
    const hex = (await eth.request({ method: "eth_chainId" })) as string;
    return parseInt(hex, 16);
  } catch {
    return null;
  }
}

export async function ensureInkSepolia() {
  const eth = injectedWallet();
  if (!eth) throw new Error("No wallet found.");
  const chainIdHex = "0x" + INK_SEPOLIA.id.toString(16);
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainIdHex }] });
  } catch (e: unknown) {
    const code = (e as { code?: number })?.code;
    if (code === 4902) {
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainIdHex,
            chainName: INK_SEPOLIA.name,
            nativeCurrency: INK_SEPOLIA.nativeCurrency,
            rpcUrls: [...INK_SEPOLIA.rpcUrls.default.http],
            blockExplorerUrls: [INK_SEPOLIA.blockExplorers.default.url],
          },
        ],
      });
    } else throw e;
  }
}

export function walletClient() {
  const eth = injectedWallet();
  if (!eth) throw new Error("No wallet found.");
  return createWalletClient({ chain: INK_SEPOLIA as never, transport: custom(eth as never) });
}

export function onWalletChange(handler: () => void): () => void {
  const eth = injectedWallet();
  if (!eth?.on) return () => {};
  const fn = () => handler();
  eth.on("accountsChanged", fn as never);
  eth.on("chainChanged", fn as never);
  return () => {
    eth.removeListener?.("accountsChanged", fn as never);
    eth.removeListener?.("chainChanged", fn as never);
  };
}

export const FAUCET_URL = "https://inkonchain.com/faucet";

/** Deep links that reopen this exact URL inside a mobile wallet browser.
 *  The full URL (including the #k= key) is carried through. */
export function mobileWalletLinks(url: string): { name: string; href: string }[] {
  const bare = url.replace(/^https?:\/\//, "");
  return [
    { name: "MetaMask", href: `https://metamask.app.link/dapp/${bare}` },
    { name: "Coinbase Wallet", href: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(url)}` },
    { name: "Rainbow", href: `https://rnbwapp.com/dapp?url=${encodeURIComponent(url)}` },
  ];
}
