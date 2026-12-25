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

- **Create link** — amount, memo, recipient → shareable link + QR.
  Link payload lives in the URL fragment (`/p#…`), so no backend/database.
- **Pay page** — amount largest, network/gas/custody stated before the button,
  honest privacy line. Connects a browser wallet, switches/adds Ink Sepolia,
  sends test ETH straight to the recipient, waits for confirmation.
- **Private payment** — ERC-5564 stealth recipient: recipient enables private
  receiving once (keys generated in-browser, testnet only), payer derives a
  fresh one-time stealth address, pays it, then posts the announcement to the
  canonical ERC-5564 announcer `0x55649E01B5Df198D18D95b5cc5051630cfD45564`
  (verified deployed on Ink Sepolia). Recipient address hidden; sender,
  amount and time stay public — the UI says so. Never marketed as anonymous.
- **Receipt** — amount, private/public, date, reveal-transaction tap to the
  Ink Sepolia explorer.
- **Dashboard** — links + payments stored in this browser (localStorage).
- **Light / dark mode** — toggle in the nav (and dashboard sidebar/top bar).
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

- `npm test` 7/7, `tsc --noEmit` clean, `next build` clean (4 routes).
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
