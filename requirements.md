# KoboValt requirements

Build from scratch in this new workspace; do not look for or import old files, history, or projects.

- Consistent KoboValt branding and modern deep-slate/black UI with emerald and gold accents.
- Eight plans: 28, 45, 60, 90, 120, 180, 270, 365 days. Configurable amounts and maturity payouts; disabled plans hidden.
- Automated deposits and funded vault activation, no manual review or approval queues.
- Real-time per-vault daily rate (total payout divided by days), accrued amount, day/hour/minute/second countdown, and progress. Funds locked until server-authoritative maturity. Maturity settlement idempotently credits payout balance.
- Fixed bottom navigation: Home, Active Plans, Account; Admin Control only for authenticated site admins. Backend must enforce role checks independently.
- Mobile Money top-up details only shown after Top Up in Account. Top-up credit follows trusted provider confirmation. Until real provider credentials/integration exist, use visibly labeled sandbox transactions, never imply real money was received.
- Funding and maturity payout balances separate. Optional withdrawal flow minimum UGX 5,000, demo automatically paid; payout funds not reinvestable.
- Admin settings manage eight terms and payment recipient, without approval queues. Project owner obtains admin role through authenticated platform ownership, not an entered email or client toggle.
- Logged-out preview may display a clearly labeled interactive local sample portfolio; sample balances must never be confused with authenticated real funds. Signed-in sandbox accounts use the database.
- Create frontend, backend, database schema and migrations; persistent business-rule tests. Verify build or typecheck and a healthy server API health endpoint before completion.
