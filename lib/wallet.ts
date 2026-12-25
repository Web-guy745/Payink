import { createPublicClient, createWalletClient, custom, http, type Address } from "viem";
import { INK_SEPOLIA } from "./payink";

export const publicClient = createPublicClient({ chain: INK_SEPOLIA as never, transport: http() });

declare global { interface Window { ethereum?: { request: (a: { method: string; params?: unknown }) => Promise<unknown> } } }

export async function connectWallet(): Promise<Address> {
  if (typeof window === "undefined" || !window.ethereum) throw new Error("No wallet found. Install a browser wallet, then reload.");
  const accounts = (await window.ethereum.request({ method: "eth_requestAccounts" })) as Address[];
  if (!accounts?.[0]) throw new Error("No account returned by wallet.");
  await ensureInkSepolia();
  return accounts[0];
}

export async function ensureInkSepolia() {
  if (!window.ethereum) throw new Error("No wallet found.");
  const chainIdHex = "0x" + INK_SEPOLIA.id.toString(16);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainIdHex }] });
  } catch (e: unknown) {
    const code = (e as { code?: number })?.code;
    if (code === 4902) {
      await window.ethereum.request({ method: "wallet_addEthereumChain", params: [{
        chainId: chainIdHex, chainName: INK_SEPOLIA.name,
        nativeCurrency: INK_SEPOLIA.nativeCurrency,
        rpcUrls: [...INK_SEPOLIA.rpcUrls.default.http],
        blockExplorerUrls: [INK_SEPOLIA.blockExplorers.default.url],
      }] });
    } else throw e;
  }
}

export function walletClient() {
  if (!window.ethereum) throw new Error("No wallet found.");
  return createWalletClient({ chain: INK_SEPOLIA as never, transport: custom(window.ethereum as never) });
}
