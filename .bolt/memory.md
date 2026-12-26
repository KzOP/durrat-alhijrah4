# Project memory

## Product intent & audience

- **درة الهجرة للعقارات**: real estate listings site for "درة الهجرة", Arabic-speaking audience (RTL UI).
- Stack: Vite + React + TypeScript, Firebase backend, deployed on Vercel (serverless functions under `api/`).
- Staff/internal users add property listings (apartments, villas, rentals, lands) via a form in `src/durrat/App.tsx` that saves to Firebase.
- Telegram integration: new land ("أرض") listings are auto-published to a dedicated Telegram lands channel; other property types have similar channel notifications.

## Brand personality & voice

- Arabic-language messaging, professional real-estate tone; Telegram posts use formatted Arabic with structured listing details.

## Visual design & UX direction

- App code lives under `src/durrat/` (main app component `App.tsx`, lib helpers like `property-meta.ts`).
- User-facing failure handling pattern: non-blocking notifications — background integrations (e.g., Telegram) must never block Firebase saves; show a simple alert/toast and log to console.

## Decisions, constraints & rationale

- Existing server-side Telegram modules live in `src/durrat/server/land-telegram.ts` with route `src/routes/api/public/send-land-telegram.ts` (POST). Note: routing differs from Vercel-style `api/` path — actual route is `/api/public/send-land-telegram`.
- Secrets stay server-side only: env vars `TELEGRAM_BOT_TOKEN`, `TELEGRAM_LANDS_CHANNEL_ID` (never `VITE_` prefixed). Missing env vars → API returns "channel not configured" message and no send occurs.
- Telegram land message includes: listing number, land type (تجارية/سكنية — default سكنية for unrecognized land types), city/neighborhood, area, price, Google Maps link (from coordinates), listing link; main photo sent via `sendPhoto` with caption, fallback to `sendMessage` on photo failure.
- Auto-Telegram send fires only on new listing creation (not edits) and only when type is land.
- User requires minimal-diff delivery: list created/modified file paths with contents, no full project archive, no new Firebase collections/groups.
- Build fixes made (legacy defects, outside feature scope): added missing `isDuplicateSerial` to `src/durrat/lib/property-meta.ts`; fixed mock-response reuse in `src/test/telegram-notify.test.ts`.

## Open questions & assumptions

- Assume existing Telegram feature is complete and correct; verified via passing tests/build.
- Assume user will configure both Vercel env vars and redeploy; no confirmation yet that this is done.
- Land type mapping relies on string matching of the listing type text (e.g., "أرض تجارية") — could mislabel unusual type strings.