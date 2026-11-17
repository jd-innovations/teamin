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
- ~~Apple sign-in on device~~ Done 2026-11-16: native Sign in with Apple creates the Supabase user
  and profile. Apple's "Sign Up Not Completed" sheet cleared on its own after the nonce build; the
  last blocker was a typo in the Supabase Apple provider's Client IDs (bundle id missing its final
  "d"), which Supabase reported as "Unacceptable audience in id_token".
- Supabase Auth: enable the Apple provider; optionally enable leaked-password protection.
- Decide the domain (joinnapp.com vs joinn.app): trim `associatedDomains`, fill Team ID in
  `public/.well-known/apple-app-site-association`, deploy the web export there.
- ~~Deploy `server/` (relay)~~ No longer needed (2026-11-17): chat moved to Supabase Realtime.
- WeatherKit bridge on iOS (optional): Open-Meteo serves both surfaces today.
- Signed-in web QA at Extra Large across every screen: layouts avoid fixed heights, but a full pass
  with a real session is still worth doing before TestFlight.

## Development sign-in

Supabase project `team-joined` has a dev user matching the former mock user:
`jordan@example.com` / `devpassword123` (admin). The email/password form only appears in `__DEV__`.

## Next native build

JS-only work keeps shipping to the current dev client. These wait for the next EAS build:

- Expo package updates (expo-font + 10 Expo packages flagged by expo-doctor).
- `expo-updates` (installed 2026-11-17) takes effect, so later JS changes can ship over the air.
- Camera in chat ("Take photo"): add the expo-image-picker plugin with an `NSCameraUsageDescription`.
