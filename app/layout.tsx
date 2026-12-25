import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Payink on Ink — Testnet",
  description: "Payment links, beautifully simple. Ink Sepolia testnet.",
  icons: { icon: "/favicon.svg" },
};

// Runs before first paint so the saved (or system) theme applies with no flash.
const themeScript = `(function(){try{var t=localStorage.getItem("payink-theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="light";}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
