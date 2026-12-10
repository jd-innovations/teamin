# TeamIn: build status

Last updated 2026-12-10 (TestFlight build 1.0.4; JS-only changes ship over the air on channel `testflight`).

Every launch feature in the PRD is built and running on both surfaces:

- **Web:** https://jointeamin.com, deployed with `npx vercel deploy --prod`.
- **iOS:** TestFlight build 1.0.4 (public link). JS-only changes ship over the air with
  `eas update --channel testflight --environment production`. Background answering of event pushes needs custom
  Swift, so build 1.0.5 is on hold (2026-12-08).
- **Admin:** notification controls (pause push or email per type or all at once; safety notices always on) and a
  readable notification log, 2026-12-10.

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
- Universal Links: an invite link tapped in iMessage opens TeamIn (2026-11-27).
- Calendar feed: subscribed from Me → Calendar sync with a jointeamin.com link; events show in
  Apple Calendar (2026-11-27).
- Add to Calendar on iOS 1.0.3 (system sheet) and web (.ics and Google Calendar) (2026-11-27).
- Email fallback for a member without push (2026-11-27).
- WeatherKit on iOS and web, with the Apple Weather mark (2026-11-27).
- "Take photo" on iOS 1.0.3 in a chat (sent to the tester account), a listing and the profile photo
  (2026-11-27).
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
  Weather attribution wherever weather shows. The `WEATHERKIT_*` secrets are set and live data was
  verified on 2026-11-27 (current, 10-day hourly, daily, Apple logos in light and dark).
- OpenStreetMap credit under web maps. City name from Apple's geocoder on iOS and Nominatim on
  web; BigDataCloud removed.
- "Take photo" (iOS camera, 1.0.3+) in chat, listing photos and the profile photo.
- Moderation for App Review 1.2 (docs/moderation-design.md): Terms of Use and Community Guidelines
  (accepted in the app, public at jointeamin.com/terms), objectionable-word filter on shared text and
  slurs in chat, report categories, reports on groups, events, announcements and files, moderator
  alert emails to support@, and a "we reviewed your report" notice to the reporter.
- Images: screens load resized copies through Supabase image transformations (a 2 MB listing photo
  loads as ~110 KB in a card). Web uploads are resized before upload. iOS upload resizing waits for 1.0.4.
- app.json `version` 1.0.3, with the expo-calendar, expo-font, expo-image-picker (camera, no
  microphone) and expo-location plugins. Every iOS permission text is specific to TeamIn. `npm ci`, typecheck,
  74 tests and the web export pass.

## Still to test

Nothing outstanding: every feature has been tried on a device or account.

## Before App Store submission

1. **TestFlight and the App Store listing:** production build, screenshots, description, privacy
   details (App Privacy questionnaire), age rating. Support URL/email: support@jointeamin.com.
2. **Build 1.0.4** (optional before launch): resize iPhone photos before upload
   (expo-image-manipulator) and the 11 pending Expo patch updates (see CLAUDE.md before running
   `expo install --fix`).

Done on 2026-11-27: build 1.0.3 installed and receiving updates; support@jointeamin.com created
(mail at Hostinger, already linked from Help & Support); signed-in pass at Extra Large text, light
and dark.

## Parked or optional

- Sign in with Apple on web (needs a Services ID).
- Redesign of the Live Activity displays.
- Two group banners.
- Live Activity updates pushed from the server (live scores). Needs an APNs .p8 key; Expo's push
  service can't send them.
- Android, after iOS ships.

## Development sign-in

A dev user exists in the `team-joined` Supabase project; its password is kept outside the repo.
The email and password form only appears in `__DEV__` builds.
