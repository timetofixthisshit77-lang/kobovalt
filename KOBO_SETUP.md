# KoboValt setup

This app was created from scratch in `/home/ubuntu/kobovalt`. It does not use an earlier project or imported balances. The frontend is React/TypeScript, the backend is Express/tRPC, and the database is MySQL through Drizzle.

## Run and verify

Use `pnpm dev` for development, `pnpm check` for TypeScript validation, and `pnpm build` followed by `pnpm start` for production serving. The server honors `PORT` (default 3000). Apply the checked-in schema with `pnpm db:migrate` using `DATABASE_URL`. The migration has been applied to the new managed project database. `/api/health` checks the connection, migration fingerprint, and application tables; it returns HTTP 200 with `status: healthy` when ready.

`pnpm test` runs ordinary regression tests. Database integration tests intentionally skip outside an isolated environment so test writes cannot affect shared application data. Run the complete database suite with `manus-webdev-test run --empty-db --setup 'pnpm db:migrate' -- pnpm test` when the supplied isolated runner is available.

## Accounts and admin

Authentication uses the new project's secure Manus OAuth integration. The verified project-owner identity receives the site's admin role. Other users cannot access admin procedures. Admin Control edits the eight terms and payment-recipient settings; active vaults retain their original snapshots. No approval queues exist.

## Automated vaults

Top-up funding is separate from matured payout money. A funded lock starts immediately and records its exact maturity. Daily accrual and client countdowns are informational; only the backend can unlock money. A native server worker reconciles matured vaults every 15 seconds and on restart. Account reads and spending also reconcile due vaults. Transactions and unique ledger keys prevent double spending or double credits. An inactive instance catches up when it resumes; the display may show settlement in progress for a short interval after zero.

## Payment mode: sandbox

The app currently supports automated **sandbox** top-ups and withdrawals only. Signed-in sandbox funds persist in mode-separated database wallets. The logged-out demo is a visibly labeled local sample portfolio. Sample payouts are not guaranteed investment returns, and no real money is received or sent. Mobile Money recipient details appear only in Account → Top Up (and inside role-protected administrative configuration).

Do not send real money to the sample recipient. Editing the recipient or supplying credential-looking variables does not connect a provider. `KOBO_PAYMENT_MODE=live` makes unsupported live transactions fail closed and never converts sandbox balances. A genuine collection/disbursement provider adapter must be implemented and verified before production funds can be accepted.

The callback foundation at `/api/payments/webhook` uses `KOBO_WEBHOOK_SECRET`, HMAC SHA-256 over `timestamp + '.' + rawBody`, a five-minute timestamp window, and persisted reference/amount/currency/mode matching. In this build, sandbox callbacks only acknowledge already credited sandbox records; arbitrary transaction IDs cannot credit money. No real provider end-to-end payment flow has been tested.
