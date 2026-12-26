import type { Metadata } from "next";
import SiteNav, { SiteFooter } from "../../components/SiteNav";

export const metadata: Metadata = { title: "Payink on Ink — Testnet privacy" };

export default function PrivacyPage() {
  return (
    <>
      <SiteNav />
      <main className="center">
        <section className="card pay-card" aria-label="Testnet privacy notice">
          <p className="eyebrow">Payink on Ink · Ink Sepolia testnet</p>
          <h2>Privacy, plainly.</h2>
          <div className="privacy-copy">
            <p>
              Payment link details are encrypted in your browser. Our server
              stores ciphertext only and never receives the key in the link.
            </p>
            <p>
              To understand testnet usage, we count aggregate events: pages
              viewed in the dashboard, links created and opened, wallets
              connected, and payments started, confirmed or failed. Amounts
              are stored only as broad buckets. Confirmed payments and
              private announcements are verified on Ink Sepolia and
              deduplicated without keeping the transaction hash.
            </p>
            <p>
              We do not collect memos, recipient or stealth addresses,
              decryption keys, exact amounts, IP addresses, or wallet
              profiles. An anonymous id rotates monthly and is salted and
              hashed before storage, so tester counts stay approximate.
            </p>
            <p>
              Analytics events are deleted after 90 days. Private payment
              means the recipient address stays hidden; the sender wallet,
              amount and time are public on Ink. It is never anonymous.
            </p>
            <p>
              Analytics respect your browser Do Not Track setting. You can
              also opt out on this device by setting
              {" "}<code>payink-analytics-opt-out</code> to <code>1</code> in
              local storage.
            </p>
          </div>
          <a className="btn ghost" style={{ marginTop: 24 }} href="/dashboard">Open dashboard</a>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
