# KoboValt requirements

KoboValt uses a modern deep-slate/black interface with emerald and gold accents. Continue the current new standalone application without importing older projects.

## Accounts

Account offers application-owned Sign Up and Log In with email or Uganda phone identifier and password. Better Auth handles hashing, session lifecycle and security. New signups have the user role by default; the normalized exact email `brightreachstudio7@gmail.com` is the permanent administrator, enforced server-side on signup and login/session mapping in both authentication and app user records. Seeding is idempotent and never replaces an existing password. Sessions persist across refresh, expire and revoke on logout. Backend session checks protect vault activation and all wallet operations. An authenticated admin sees exactly four bottom tabs: Home, Active Plans, Account, and Admin Control. Phone/email identifiers are not ownership-verified without an SMS/mail provider; do not pretend verification or password reset is available.

## Editable packages

The initial catalog contains ten packages with 14, 28, 45, 60, 90, 120, 150, 180, 270 and 365 days, grouped into short/medium/long tiers. Admin may create, edit, hide or delete packages and save them to the database. Fields: stable package ID, name, tagline, tier, integer duration, whole UGX lock amount, full-term interest rate (%), and active/hidden status. Multiple packages may share a duration. Payout is calculated as amount × (1 + rate / 100), rounded to whole UGX; daily accrual is total maturity payout divided by days. Both recalculate instantly in the editor and server-side on save. The catalog reflects saved settings immediately and hides inactive packages. Existing active vaults retain original snapshots even if their package changes or is deleted.

## Wallet and vault behavior

Top-ups and funded vault activation remain automated, with no approval queues. Funds stay locked until server-authoritative maturity. Live daily accrual, amounts, day/hour/minute/second countdowns, and progress remain informational. Exactly-once maturity credits a separate payout balance. Payouts cannot be reinvested. Minimum withdrawal is UGX 5,000. Payment details appear only after Top Up in Account, aside from restricted payment settings. Until a real payment-provider adapter is connected, top-ups and withdrawals use clearly labeled sandbox funds and never receive/send real money. A logged-out sample view may show illustrative tracking but must not activate vaults or mutate a wallet without login.

## Verification

Test actual signup/login (email and phone), role enforcement, session persistence and logout, admin create/edit/hide/delete and derived calculations, automatic top-up, and protected locking through real HTTP and browser flows in an isolated database/server. Do not mutate shared app data for tests. Preserve existing data in additive migrations; seed only the explicitly requested admin. Run pnpm check, pnpm build, and verify /api/health returns healthy before saving the updated version.
