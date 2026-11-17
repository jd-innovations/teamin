# Team Joined

Team/group app for sports clubs: groups with join codes, schedules with availability, real-time
messaging, a sports-equipment marketplace, and a promo-code wallet. One Expo codebase renders the
iOS app and the web app (which also hosts the admin dashboard).

Product spec and phased plan: [`docs/`](docs). Working conventions for agents and contributors:
[`CLAUDE.md`](CLAUDE.md).

## Run it

```bash
npm install
cp .env.example .env        # fill in the Supabase URL + publishable key
npm run web                 # web at http://localhost:8081
npm run relay               # optional: real-time relay at :8787 (set SUPABASE_URL to verify JWTs)
```

iOS needs the custom dev client (native maps, notifications, Apple sign-in), built on a Mac or EAS:

```bash
npx expo prebuild --platform ios && npx expo run:ios     # local
eas build --profile development --platform ios            # or EAS
npm start                                                 # then connect the dev client
```

Without a `.env` the app runs against in-memory mock data with a fixed mock user.

## Backend

Supabase project `team-joined`. Schema lives in `supabase/migrations/` (applied via the Supabase
MCP or CLI), dev data in `supabase/seed.sql`, push fan-out in `supabase/functions/notify`.
Real-time chat runs on Supabase Realtime (broadcast from database triggers; see
`docs/messaging-design.md`). The Node relay in `server/` is no longer used by the app.

## Deploy the web app

`npm run build:web` exports a static SPA to `dist/`. `vercel.json` is ready for Vercel (SPA rewrite
plus the Apple App Site Association content type); any static host works. Fill in the Team ID and
final domain in `public/.well-known/apple-app-site-association` first.

## iOS release checklist

- `app.json`: set `extra.eas.projectId` (from `eas init`), keep one of the two `associatedDomains`.
- Supabase Auth: enable the Apple provider (Services ID, key, team id).
- Apple Developer: Sign in with Apple and Push Notifications capabilities, APNs key uploaded to EAS.
- `eas build --profile production --platform ios` then `eas submit`.
