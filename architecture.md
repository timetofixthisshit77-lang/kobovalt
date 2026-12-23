# KoboValt architecture

New standalone workspace. React 19 + TypeScript + Vite frontend, Express/tRPC backend, Drizzle and managed MySQL persistence. Manus OAuth authenticates users; database site roles protect admin procedures. No previous app or data is imported.

## Design

Dark editorial fintech dashboard: ink-black canvas (#0c0f13), slate cards, emerald (#35dca0) as signature accent, champagne gold for longer terms. Spacious left-aligned headings, compact technical labels, four-column term catalog on desktop and single-column on phones. A bespoke geometric vault mark pairs with a Manrope wordmark; DM Sans for UI and tabular numeric displays. Bottom navigation remains fixed; desktop page uses a wide readable content frame, thin ruled sections, and deliberately low-decoration portfolio summary cards. Motion is restrained: 160ms button/hover transitions, staggered card entrance, one-second counters without layout shifts; respect reduced motion. Brand: deliberate, transparent, dependable. Voice examples: 'Give your money a little time.' and 'Your term. Your pace.'

## Connected behavior

Public catalog exposes enabled plans and mode. Authenticated account state includes separate funding and payout balances, immutable vault snapshots, and ledger activity. A server-authoritative transactional lock spends eligible funding exactly once. Periodic native backend maturity reconciliation and on-access reconciliation credit payouts exactly once, using durable status/ledger guards; an inactive instance catches up on restart. Client clocks render informational accrual only, never authorize spend.

Mobile Money account details are fetched and displayed only inside the Account Top Up dialog. Production funds require verified payment-provider confirmation; arbitrary transaction IDs cannot credit money. The default application is explicitly sandbox mode. Signed-in sandbox transactions are persistent and mode-separated; the logged-out demo is local illustrative data, not an authenticated account. Live collection remains unavailable until a genuine provider integration is connected. No approval queues.

## Routes and deployment

Routes: `/`, `/active-plans`, `/account`, `/admin`. Standard Dockerfile serves compiled backend and client, honoring PORT. `/api/health` checks database readiness. Metadata and platform logo identify KoboValt. Run focused automated tests, `pnpm check`, `pnpm build`, and HTTP health/route-manifest checks before saving to canonical main. No publication requested in the latest user specification.
