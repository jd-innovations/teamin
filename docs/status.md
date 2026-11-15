# Team Joined — build status

Last updated 2026-09-15. All nine phases of the implementation plan are implemented and committed.
Web surface verified in the browser against the live Supabase project; iOS surface written but not
yet built (needs a Mac or EAS).

## Done, per phase

| Phase | Status | Verified |
|---|---|---|
| 1 Foundation & theme | Done | Theme + font scale on web; typecheck; no raw values |
| 2 Groups | Done | Create, join by code, roster on Supabase with RLS |
| 3 Schedule | Done | Events, responses, capacity/waitlist, OSM map, Open-Meteo forecast, reminder toggle |
| 4 Messaging | Done | Inbox, chat, reactions, report flow, relay fan-out between two tabs |
| 5 Marketplace | Done | Feed, filter, detail, message seller, storage policies |
| 6 Wallet | Done | Redeem success/expired/already-redeemed paths |
| 6.5 Admin dashboard | Done | Overview, reports resolve, admin policies, non-admin gate |
| 7 Push & links | Done | Trigger → edge function → Expo push API round trip; AASA template |
| 8 Auth | Done | Sign-in wall; RLS denies anonymous; RPCs authenticated-only; relay JWKS check |
| 9 Hardening | Done | Web export builds; sign-in at Extra Large + dark; account deletion; EAS/Vercel configs |

## Needs a Mac, an Apple account, or a decision (not doable from this environment)

- ~~Build the iOS dev client~~ Done 2026-11-13: EAS project `@dhjesus122/team-joined`, development
  build installed on a registered iPhone and running against the local dev server.
- ~~Upload an APNs key to EAS~~ Done 2026-11-13: the iPhone registered a push token and received a
  test push through Expo's push API (receipt "ok").
- Apple sign-in on device: **blocked on Apple's side** (paused 2026-11-15). The native sheet fails
  with "Sign Up Not Completed" before any request reaches Supabase. Verified correct: build
  entitlement `com.apple.developer.applesignin` (team ZSH27U747N), App ID capability as primary,
  fresh provisioning profiles, agreements accepted, Supabase Apple provider + client ID, device
  (Sign in with Apple works in other apps). Tried: capability off/on + rebuild. Next options: read the
  device log (libimobiledevice) for Apple's real error, or Apple Developer Support. Developer
  sign-in works meanwhile.
- Supabase Auth: enable the Apple provider; optionally enable leaked-password protection.
- Decide the domain (joinnapp.com vs joinn.app): trim `associatedDomains`, fill Team ID in
  `public/.well-known/apple-app-site-association`, deploy the web export there.
- Deploy `server/` (relay) with `SUPABASE_URL` and `ALLOWED_ORIGINS`; set
  `EXPO_PUBLIC_SOCKET_URL` for production builds.
- WeatherKit bridge on iOS (optional): Open-Meteo serves both surfaces today.
- Signed-in web QA at Extra Large across every screen: layouts avoid fixed heights, but a full pass
  with a real session is still worth doing before TestFlight.

## Development sign-in

Supabase project `team-joined` has a dev user matching the former mock user:
`jordan@example.com` / `devpassword123` (admin). The email/password form only appears in `__DEV__`.
