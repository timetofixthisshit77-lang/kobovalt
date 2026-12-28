# Cloudflare Workers deployment (KoboValt)

This is an isolated Cloudflare entrypoint; the existing Railway/Render Node entrypoint remains unchanged.

## Required Cloudflare setup
1. In Cloudflare dashboard, create a Workers account/project on the Free plan.
2. Create a Hyperdrive configuration for the existing TiDB Cloud MySQL database. Use TiDB's public TLS endpoint and credentials. Copy the Hyperdrive ID into `wrangler.jsonc` (replace the placeholder).
3. Set Worker secrets/variables to the existing production values: `KOBO_AUTH_SECRET`, `BETTER_AUTH_URL`, `APP_URL`, `KOBO_AUTH_ALLOWED_HOSTS`, and any Manus OAuth/API configuration currently required by the app. Include the Worker hostname in trusted/allowed hosts.
4. Build static frontend assets with `pnpm build:static`, then deploy the Worker with Wrangler.
5. Keep Railway online until Cloudflare health, signup/login, admin, vault actions, manual deposit/withdrawal, and maturity recovery are tested.

## Database
This Worker uses Hyperdrive to reach the existing TiDB MySQL database. It does not create or migrate schema automatically. The database must already contain all Drizzle migrations and production data. Do not run destructive schema changes or import into the live database during initial setup.

## Scheduled maturity recovery
Cloudflare Cron runs once per minute and invokes the existing reconciliation logic. This replaces the always-running 15-second interval on the Node server; due vaults may be reconciled up to about one minute later.

## Free-plan limits
Workers Free has request/CPU limits and Hyperdrive's Free allowance is 100,000 database statements per day. Exceeding a limit can cause requests to fail. Monitor usage before switching off Railway.
