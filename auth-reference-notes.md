# Authentication reference notes

Official Better Auth documentation consulted for this upgrade:

- https://www.better-auth.com/docs/authentication/email-password — maintained scrypt password hashing, signUpEmail/signInEmail, seven-day persistent sessions, changePassword with current password. Email verification/reset require actual mail delivery; no provider supplied.
- https://www.better-auth.com/docs/plugins/username — username plugin adds fields and signup aliases. KoboValt wrappers normalize Uganda phone identifiers; these are not SMS-verified.
- https://www.better-auth.com/docs/adapters/drizzle — Drizzle MySQL adapter schema map user/session/account/verification; generate/apply additive Drizzle migrations; date-mode timestamps.
- https://www.better-auth.com/docs/reference/options — dynamic baseURL allowedHosts, trustedProxyHeaders, explicit cookie SameSite None/Secure for HTTPS Preview, custom separate cookie prefix, no disabling CSRF/origin checks. Dynamic API calls need request headers Host or fallback. Client role is never authority.

Installed better-auth version 1.7.31 from registry. Playwright 1.66.1 and Chromium installed. Session auth replaces Manus-only application login; gateway project visibility remains separate. Real Mobile Money integration remains unavailable; sandbox transactions only. Auth secret is environment-supplied or durably generated into a server-only database table; do not log or commit it.
