# KoboValt setup

KoboValt was created from scratch in `/home/ubuntu/kobovalt`. It uses React/TypeScript/Vite, Express/tRPC, and Drizzle/MySQL. This upgrade keeps the new application and its existing vault data; it does not import a previous project.

## Run and verify

Use `pnpm dev` for development, `pnpm check` for TypeScript validation, and `pnpm build` followed by `pnpm start` for production serving. The server honors `PORT` (default 3000). Apply the checked-in additive migrations with `pnpm db:migrate` using `DATABASE_URL`. `/api/health` checks database connectivity, migration readiness, and financial/authentication tables. It returns HTTP 200 and `status: healthy` when ready.

The managed database is shared. Do not run signup, top-up, lock, package-editing or migration tests against it. Run regression tests in an isolated database:

```sh
manus-webdev-test run --empty-db --setup 'pnpm db:migrate' -- pnpm exec vitest run --no-file-parallelism
```

After building, run actual browser/HTTP journeys with an independently seeded test admin:

```sh
rm -f /tmp/kobovalt-e2e-admin.json
manus-webdev-test run --empty-db \
  --setup 'pnpm db:migrate && KOBO_ADMIN_SEED_OUT=/tmp/kobovalt-e2e-admin.json pnpm exec tsx scripts/seed-admin.ts' \
  --server 'pnpm start' --server-timeout 60s \
  -- pnpm exec playwright test
```

Install Chromium with `pnpm exec playwright install chromium` when needed. The runner injects the separate database URL and server port. Test users, wallets and packages are disposable and are not inserted into the managed application database.

## Accounts and admin

Account provides Sign Up and Log In with email or a Uganda phone identifier and password. Better Auth owns password hashing and seven-day database sessions. Cookies are HttpOnly, Secure and SameSite=None for embedded HTTPS Preview; session lookups forward actual host headers. New accounts are ordinary users except the exact, case-insensitive `brightreachstudio7@gmail.com` identity, which is permanently promoted in both auth and application records on signup and session mapping. Backend authorization protects every wallet operation and Admin Control; client visibility is not the security boundary. Signing material comes from `KOBO_AUTH_SECRET` or a durably generated server-only database secret.

Phone formats `0700123456`, `256700123456` and `+256700123456` refer to the same login identifier. Phone/email ownership is not verified: no SMS or mail provider has been supplied. Password reset and verification delivery are not connected. Signed-in users can change their password in Account, providing the current password and revoking other sessions. Application accounts replace Manus application login; Manus project visibility remains separate.

Ensure the permanent admin with `pnpm exec tsx scripts/seed-admin.ts`. The default email is `brightreachstudio7@gmail.com`. If absent, the script creates it and writes the generated password only to the private, mode-0600 file `/tmp/kobovalt-admin-credentials.json`; never commit that file or put credentials in the browser bundle. If already present, the script promotes both role records and preserves its existing password. Only a newly created password is available from the private output file; for an existing account, sign in with its current password. `KOBO_ADMIN_SEED_EMAIL` and `KOBO_ADMIN_SEED_OUT` support controlled isolated setup. All admin accounts see four bottom tabs: Home, Active Plans, Account, and Admin Control.

## Packages and automated vaults

The initial catalog contains ten terms: 14, 28, 45, 60, 90, 120, 150, 180, 270 and 365 days. Admin Control creates, edits, hides and deletes packages. Name, tagline, tier, duration, amount, full-term interest rate and visibility are editable. Maturity payout and daily accrual recalculate while editing and are calculated again by the server. The rate is a full-term percentage, not an APR; Stable package IDs permit multiple packages with the same duration. Saved package changes immediately refresh Home; active vaults keep their original amount, duration and payout even after package changes/deletion.

For an existing legacy settings row, `pnpm exec tsx scripts/upgrade-packages.ts` explicitly normalizes its saved package fields and adds the missing 14/150-day defaults once. Modern custom or empty catalogs are not repopulated. This operation changes package configuration only, not wallets or vault snapshots.

Top-up funding and matured payouts are separate balances. A funded lock starts immediately. Daily accrual and countdowns are informational: only the backend unlocks money. Matured vaults are settled when the server starts, when an account is read or spent from, and when the admin overview is opened; there is no background timer, so an idle app can sleep. Transactions and unique ledger keys prevent double spending or duplicate maturity credits. An inactive server catches up when it resumes. Payouts cannot be reinvested; the minimum withdrawal is UGX 5,000. Deposits and withdrawals go through admin approval queues.

## Direct Mobile Money and manual approvals

KoboValt does not call a payment gateway or accept gateway API keys. The admin role `brightreachstudio7@gmail.com` configures MTN MoMo and Airtel Money receiving phone numbers, each registered account name, and the payment instructions in Admin Control. Users only see these details after opening Account → Top Up. They submit the network, amount, sender number, and Mobile Money transaction ID; the backend records a pending deposit without crediting it. The admin checks the transaction with the Mobile Money account outside the app, then approves (credit once) or rejects it. Duplicate incoming transaction IDs are refused.

For withdrawals, the app holds the requested amount from the matured-payout balance and creates a pending request. The admin sends money externally using the displayed network, phone, and registered name, then records the actual payout transaction ID to mark it paid. Rejection refunds the held balance exactly once. KoboValt does not initiate or claim to verify the external Mobile Money transfer; admin review is the trust boundary. Never approve a deposit or mark a payout paid unless you have confirmed/completed it in the provider's own app/account. Test this workflow only in an isolated database (`manus-webdev-test`); only approve money you have actually received.
