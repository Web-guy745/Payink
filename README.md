# Payink on Ink — Testnet (localhost)

Payment links on **Ink Sepolia** (chain 763373). Testnet only, no real funds,
no custody, nothing deployed to mainnet.

## Run it

```bash
cd ~/workspace/projects/payink/app
npm install
npm run dev        # http://localhost:3100
# or production: npm run build && npm run start
npm test           # unit tests
```

## What works

- **Create link** — amount, memo, recipient, optional expiry → short
  shareable link + QR: `/p/<id>#k=<key>`. The payment payload is encrypted
  in the browser (AES-GCM, key only in the URL fragment, never sent to the
  server) and the ciphertext is stored via `/api/links` in a private Vercel
  Blob store. A storage leak reveals no amount, memo or recipient; the GCM
  tag makes records tamper-evident and the id is bound as AAD. Legacy
  self-contained links (`/p#…`) still work, and creation falls back to one
  automatically if short-link storage is unavailable. Local dev without a
  Blob token stores records under `.data/`.
- **Pay page** — amount largest, network/gas/custody stated before the button,
  honest privacy line, expiry shown. Wallet state machine: no-wallet mobile
  deep links (MetaMask/Coinbase/Rainbow, full link incl. key), wrong-network
  switch prompt, connected account + balance, insufficient-balance warning
  with faucet link, step progress, human error messages, already-paid
  detection, and retry for a failed private announcement (the payment
  itself is never silently half-reported).
- **Private payment** — ERC-5564 stealth recipient: recipient enables private
  receiving once (keys generated in-browser, testnet only), payer derives a
  fresh one-time stealth address, pays it, then posts the announcement to the
  canonical ERC-5564 announcer `0x55649E01B5Df198D18D95b5cc5051630cfD45564`
  (verified deployed on Ink Sepolia). Recipient address hidden; sender,
  amount and time stay public — the UI says so. Never marketed as anonymous.
- **Receipt** — amount, private/public, date, reveal-transaction tap to the
  Ink Sepolia explorer.
- **Landing** — entry screen only ("Get paid with a link." / "One link.
  Straight to your wallet. Private if you like.") with one action:
  Open dashboard.
- **Dashboard** — single navigation (sidebar on desktop, floating bottom
  nav with centre Create on mobile); create flow lives at
  `/dashboard/create`. Links + payments stored in this browser
  (localStorage).
- **Testnet analytics** — password-protected `/admin` dashboard with
  aggregate events only (page views in the dashboard, links created/opened,
  wallets connected, payments started/confirmed/failed, announcements).
  No memos, recipients, keys, IP addresses, wallet profiles or exact
  amounts; confirmed payments/announcements are verified on Ink Sepolia
  and deduplicated without storing transaction hashes. Events expire
  after 90 days. Set `PAYINK_ADMIN_PASSWORD` in Vercel (see
  `.env.example`); there is no default password. Notice at `/privacy`.
- **Light / dark mode** — toggle in the dashboard sidebar/top bar (and
  pay/receipt nav); the landing entry screen has no toggle.
  Choice persists in `localStorage` (`payink-theme`); first visit follows the
  system preference. UI matches the approved landing/dashboard mocks in both
  modes; grain shade is background-only, cards stay solid.

## Honest limits (testnet MVP)

- Default asset is **test ETH**. No verified Ink Sepolia stablecoin address
  was found in official docs, so none is guessed. Set
  `NEXT_PUBLIC_TOKEN_ADDRESS/_SYMBOL/_DECIMALS` (see `.env.example`) to enable
  an ERC-20 you control.
- Gas is paid in test ETH by the payer's wallet. Ink paymaster (gas in
  stablecoins) is mainnet-oriented and not wired in yet.
- Private keys for stealth receiving live in localStorage — testnet only.
  Production needs encrypted backup/recovery and a scanner/inbox to find and
  sweep stealth payments (recipient-side check logic exists in
  `lib/payink.ts` and is unit-tested).
- A real payment needs a wallet with Ink Sepolia test ETH (Ink faucet).

## Verified 2026-12-25

- `npm test` 17/17 (incl. short-link crypto: round-trip, wrong key, tamper,
  swapped id, record validation, wallet error mapping), `tsc --noEmit`
  clean, `next build` clean (8 routes incl. `/api/links`, `/p/[id]`).
- Localhost E2E: encrypt → POST /api/links 201 → GET ciphertext-only →
  decrypt round-trip; collision 409, missing 404, invalid 400, past
  expiry 400. Short URL is ~59 chars vs ~300 for the legacy fragment link.
  Headless-Chromium screenshots of the short-link pay page (desktop +
  mobile, no-wallet deep links) and create flow checked visually.
- Ink Sepolia RPC `eth_chainId` = `0xba5ed` (763373); ERC-5564 announcer has code.
- Localhost E2E (headless Chromium): created public + private links, opened
  private pay page, no-wallet error handled, dashboard rows, receipt render.
  Screenshots in `screenshots/`.
- 2026-12-25 UI pass: landing/dashboard rebuilt to the design-system mocks,
  dark/light toggle verified (click flips theme, persists across pages),
  create-link + QR flow re-verified in dark mode, desktop + mobile shots.
- Not done: an actual onchain testnet payment (needs your wallet + faucet ETH).

## Brand assets

PNG brand assets are stored base64-encoded in `assets-b64/` and restored into `public/` automatically by `predev`/`prebuild` (`scripts/restore-assets.mjs`).
