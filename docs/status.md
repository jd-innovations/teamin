# TeamIn: build status

Last updated 2026-11-27 (build 1.0.3 prepared).

Every launch feature in the PRD is built and running on both surfaces:

- **Web:** https://jointeamin.com, deployed with `npx vercel deploy --prod`.
- **iOS:** EAS preview build 1.0.2, installed on a test iPhone. JS-only changes ship over the air
  with `eas update --channel preview`.

The code is on GitHub at `jd-innovations/teamin`, and `master` is the default branch. What's left
is launch work (see the last sections), not features.

## PRD launch scope

| Area (PRD section) | Status | Notes |
|---|---|---|
| Groups (5.1) | Done | Create, join by code, roles (admin, co-manager, member) and roster. Also invite links and QR codes, leaving a group, removing members, making admins. |
| Schedule (5.2) | Done | Events with map and weather, Yes/No/Maybe with guests, capacity and waitlist, reminders. Also repeating events, editing, attendance, scores, sign-up slots, calendar feed, Add to Calendar. |
| Messaging (5.3) | Done, one deviation | Group and direct chats, history, reactions, photos, meet-up spots, read receipts, mute and archive, tappable links. Real-time runs on Supabase Realtime, not the custom socket server the PRD named (changed 2026-11-17; see "Deviations"). |
| Marketplace (5.4) | Done | Listings, browse, search, filters, sports-gear categories, no in-app payments. Also offers, listing chats, status and renewal, editing. |
| Wallet (5.5) | Done | Admin-issued promo codes, redemption history. |
| Reporting and moderation (5.6) | Done | Message reports from the long-press or right-click menu. Listing and user reports. Blocking. |
| Settings (5.7) | Done | Theme and text size on the Me tab, synced per user. |
| Auth (5.8) | Done on iOS; web uses email codes | Sign in with Apple on iOS. Emailed one-time codes on web and iOS (Resend SMTP). Sign in with Apple on web is parked. |
| Admin dashboard (5.9) | Done | Promo codes, users (edit and ban), groups, listing moderation, message and content reports, directory moderation, offers (read-only). |
| Native capabilities (7) | Done | Sign in with Apple, push through Expo and APNs, Universal Links (AASA served from jointeamin.com). |
| Design system (6, 8) | Done | Monochrome semantic tokens enforced in `app/` and `components/`. Layouts hold up at Extra Large text (full signed-in pass still to do). |

## Built beyond the PRD

- **Live Activities:** a Lock Screen and Dynamic Island countdown to the next event. The PRD had
  these out of scope.
- **People:** member profiles, blocking, a player and coach directory with approximate areas.
- **Team tools:** announcements, group files, sign-up slots, attendance, season record, a
  calendar subscription, and an email fallback for people without push.
- **Groups:** invite sheet with QR code, Messages and share link; group home location; cover photos.
- **Over-the-air updates** (expo-updates), native date and time pickers, haptics, Liquid Glass tabs.

## Deviations from the PRD

- **Real-time chat.** The PRD asked for a custom Node socket server. We replaced it with Supabase
  Realtime Broadcast on private channels, so there's no server to host. Messages stay in
  Supabase, and the PRD's messaging features are unchanged. The old relay was removed. Design:
  `docs/messaging-design.md`.
- **Web sign-in.** The PRD says Sign in with Apple JS on web. Web uses emailed codes today. Apple
  on web needs a Services ID and is parked.
- **Domain.** The PRD considered joinnapp.com or joinn.app. The product was renamed TeamIn on
  2026-11-24 and lives at jointeamin.com. Internal identifiers keep the old name (see CLAUDE.md).

## Verified on real devices and accounts

- Email-code sign-in at jointeamin.com.
- 1.0.2 build features:
  - home-screen name
  - Live Activity on the Lock Screen
  - native date and time pickers
  - header spacing
- Two accounts:
  - direct messages both ways
  - push to the iPhone account (`notify` returned `{"sent":1}`)
  - joining by code on desktop
  - leaving and rejoining with an invite link
  - the only-admin rule
  - making a member an admin
- Server rules tested on the live database, rolled back:
  - join-code rate limit
  - new code admin-only
  - membership functions
  - direct roster edits blocked

## Since the status review (2026-11-27)

- Add to Calendar per event: system sheet on iOS (1.0.3+), .ics download or Google Calendar on web.
- Weather moved to Apple WeatherKit through the `weather` edge function, for commercial use
  (docs/weather-design.md). Expanded weather sheet from the Home card and event forecasts. Apple
  Weather attribution wherever weather shows. Weather stays hidden until the four `WEATHERKIT_*`
  function secrets are set.
- OpenStreetMap credit under web maps. City name from Apple's geocoder on iOS and Nominatim on
  web; BigDataCloud removed.
- "Take photo" (iOS camera, 1.0.3+) in chat, listing photos and the profile photo.
- app.json `version` 1.0.3, with the expo-calendar, expo-font, expo-image-picker (camera, no
  microphone) and expo-location plugins. Every iOS permission text is specific to TeamIn. `npm ci`, typecheck,
  74 tests and the web export pass.

## Still to test

- Universal Links on the iPhone: an invite link tapped in iMessage should open TeamIn, not Safari.
- Email fallback: a group announcement or new event should email a member with no registered phone.
- Calendar feed: subscribe from Me → Calendar sync; events should appear in Apple Calendar.
- Add to Calendar on web (.ics download and Google Calendar). iOS waits for build 1.0.3.

## Before App Store submission

1. **Build 1.0.3** (version already bumped): `eas build --profile preview --platform ios`, then
   install it. Add to Calendar turns on, and the 1.0.3 runtime starts receiving updates. Still
   pending, on purpose:
   - 11 Expo patch updates (see CLAUDE.md before running `expo install --fix`)
2. **TestFlight and the App Store listing:** production build, screenshots, description, privacy
   details (App Privacy questionnaire), age rating.
3. **support@jointeamin.com** (parked). The Help screen and the App Store listing need a working
   support address.
4. **Signed-in pass at Extra Large text** on every screen, light and dark (PRD section 8).

## Parked or optional

- Sign in with Apple on web (needs a Services ID).
- Redesign of the Live Activity displays.
- Two group banners.
- WeatherKit on iOS. Open-Meteo serves both surfaces today; WeatherKit needs a Swift module built
  on a Mac and the entitlement.
- Live Activity updates pushed from the server (live scores). Needs an APNs .p8 key; Expo's push
  service can't send them.
- Android, after iOS ships.

## Development sign-in

Dev user in the `team-joined` Supabase project: `jordan@example.com` / `devpassword123` (admin).
The email and password form only appears in `__DEV__` builds.
