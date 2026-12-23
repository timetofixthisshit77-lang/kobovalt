# KoboValt requirements

KoboValt uses a luxury Obsidian & Gold fintech interface: #09090B/#0E0F12 backgrounds, #141519 matte cards, subtle rgba(212,175,55,0.25) borders, crisp off-white text, brushed-gold active navigation and tier badges, and #10B981 for positive accrual. Primary actions use a metallic gold gradient with dark text, glow on hover, and tactile press feedback. Continue the current new standalone application without importing older projects.

## Accounts

Account offers application-owned Sign Up and Log In with email or Uganda phone identifier and password. Better Auth handles hashing, session lifecycle and security. New signups have the user role by default; the normalized exact email `brightreachstudio7@gmail.com` is the permanent administrator, enforced server-side on signup and login/session mapping in both authentication and app user records. Seeding is idempotent and never replaces an existing password. Sessions persist across refresh, expire and revoke on logout. Logged-in users can change their password from Account. Backend session checks protect vault activation and all wallet operations. An authenticated admin sees exactly four bottom tabs: Home, Active Plans, Account, and Admin Control; the Admin Control tab polls pending deposits plus withdrawals and displays their combined count. Phone/email identifiers are not ownership-verified without an SMS/mail provider; do not pretend verification or self-service password reset is available.

## Editable packages

The initial catalog contains ten packages with 14, 28, 45, 60, 90, 120, 150, 180, 270 and 365 days, grouped into short/medium/long tiers. Admin may create, edit, hide or delete packages and save them to the database. Fields: stable package ID, name, tagline, tier, integer duration, whole UGX lock amount, full-term interest rate (%), and active/hidden status. Multiple packages may share a duration. Payout is calculated as amount × (1 + rate / 100), rounded to whole UGX; daily accrual is total maturity payout divided by days. Both recalculate instantly in the editor and server-side on save. The catalog reflects saved settings immediately and hides inactive packages. Existing active vaults retain original snapshots even if their package changes or is deleted.

## Wallet and vault behavior

Users send deposits directly to the MTN MoMo or Airtel Money receiving number configured by the administrator. Receiving numbers, registered names, and payment instructions are shown only after a signed-in user opens Account → Top Up. The user submits network, amount, sender phone, and Mobile Money transaction ID; this creates a pending deposit and never credits a wallet by itself. The administrator verifies the incoming transfer outside KoboValt and approves or rejects it. Approval credits the user's funding balance exactly once; rejection never credits funds. Duplicate transaction IDs are blocked.

After maturity, users may request payout to MTN or Airtel with network, phone, registered name, and amount. The amount is held against the user's payout balance on submission. An administrator sends the Mobile Money transfer outside KoboValt and records its payout transaction ID when marking the request paid. Rejection restores the held balance exactly once. Admin-only approval endpoints enforce valid pending-state transitions. No payment gateway/API is used, and the app does not claim to send or verify money automatically. A logged-out sample view may show illustrative tracking but must not activate vaults or mutate a wallet without login. Matured vault credits remain server-authoritative and exactly once; minimum withdrawal is UGX 5,000.

## Account activity and payment usability

Account history lists deposits, vault locks, maturity payouts, and withdrawals with clear Pending, Approved, Rejected, or Completed status badges. Top Up displays admin-configured MTN/Airtel recipient details only after the user opens the dialog; each configured number has a one-tap Copy Number control with a “Copied!” confirmation.

## Verification

Test signup/login (email and phone), role enforcement, session persistence and logout, admin package edits and calculations, pending direct-MoMo deposit, admin approval and exactly-once wallet credit, duplicate transaction rejection, withdrawal hold/paid/reject/refund, and protected locking through real HTTP and browser flows in an isolated database/server. Do not mutate shared account/payment data for tests. Preserve existing data in additive migrations. Run pnpm check, pnpm build, and verify /api/health returns healthy before saving the updated version.
