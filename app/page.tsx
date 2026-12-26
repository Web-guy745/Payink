import SiteNav from "../components/SiteNav";

/* Entry screen only: the ERAORA landing design and text the user approved,
   with one instruction and one action — open the dashboard. Creating links,
   private receiving, receipts and theme all live in the dashboard. */
export default function Home() {
  return (
    <>
      <SiteNav minimal />
      <main className="landing minimal entry">
        <section className="eraora-hero">
          <div className="eraora-copy">
            <h1>Get paid<br />with a<br /><span className="hl" data-text="link.">link.</span></h1>
            <div className="eraora-rule" aria-hidden="true" />
            <p className="eraora-sub">
              One link. Straight to your wallet.<br />
              Private if you like.
            </p>
            <a className="eraora-cta" href="/dashboard">
              <span>Open dashboard</span>
              <span aria-hidden="true">›</span>
            </a>
          </div>
          <div className="eraora-visual" aria-hidden="true">
            <div className="eraora-stem" />
            <svg className="eraora-ring" viewBox="0 0 200 200" fill="none" aria-hidden="true">
              <circle cx="100" cy="100" r="88" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeDasharray="492 61" transform="rotate(38 100 100)" />
              <circle cx="176" cy="52" r="7" fill="currentColor" />
              <circle cx="188" cy="104" r="7" fill="currentColor" />
            </svg>
            <img className="eraora-guardian" src="/guardian-wave.png" alt="" />
          </div>
        </section>
      </main>
    </>
  );
}
