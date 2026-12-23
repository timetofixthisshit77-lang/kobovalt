# KoboValt architecture

React/TypeScript/Vite, Express/tRPC and Drizzle/MySQL. Better Auth replaces Manus-only application login with email/phone-identifier and password accounts, persistent database sessions, separate HttpOnly cookies, CSRF/origin validation, and rate limiting. Auth identities map to the existing integer application-user records; existing wallets and vault snapshots are preserved rather than silently claimed by matching email. Site role is database-controlled. Passwords use the library's maintained hashing, never custom cryptography.

## Design

Preserve dark editorial fintech styling: ink-black canvas #0c0f13, slate cards, emerald #35dca0 and champagne gold #d4b976. Manrope headings, DM Sans UI, tabular numbers. Four-column desktop catalog with compact tier filters and single-column mobile cards. Fixed role-aware bottom navigation. Account has clear signup/login switching and accessible form labels. Admin exposes package editing in structured cards with live derived payout previews and explicit delete confirmation. Responsive layouts, 160ms feedback and reduced-motion support.

## Domain

Packages have stable IDs independent of duration, editable name/tagline/tier/days/amount/full-term interest rate/enabled fields. The server canonically calculates whole-UGX payout and accepts a variable package array; catalog only publishes enabled packages. Lock confirmations send package ID and reviewed duration/amount/payout; server compares fresh settings before debit, and idempotent retries return original snapshots. Package deletion does not delete a user's vault. Existing transactional locks, ledger keys, balance caps and mode segregation remain in force.

Funds are separated into top-up and matured payout balances. Payouts are non-reinvestable. Native periodic/restart/on-access reconciliation settles once, defers payouts that exceed available balance headroom, and isolates owner failures. Client accrual cannot grant spendable funds.

## Payment boundaries

Mobile Money payment details are fetched only in Account → Top Up. Sandbox transactions are automatic and labeled; production collection/disbursement remains unavailable until a genuine provider adapter and credentials are connected. HMAC callback foundation cannot mint money from arbitrary transaction IDs. Logged-out demo portfolios are illustrative only; activating a plan always requires login.

## Persistence, tests, and delivery

Better Auth schema additions and a nullable package-ID snapshot column use additive checked-in migrations. Seed an admin once through the real library signup API then grant its server-side application role; never overwrite existing credentials or put plaintext into the repository. Session signing material is environment-supplied or generated into a server-only database record. Tests run in isolated MySQL-compatible database and server, including Playwright signup/login/admin/wallet/vault journeys. Runtime honors PORT; /api/health checks migration/table readiness. Routes remain /, /active-plans, /account, /admin. Save to canonical main after checks; no public publication requested.
