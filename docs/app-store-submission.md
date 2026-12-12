# App Store submission

Everything to paste into App Store Connect for TeamIn 1.0.4, iPhone only (`supportsTablet: false`). Keep the
privacy answers in step with `lib/privacy.ts`: if the app starts collecting something new, both change.

## App information

| Field | Value |
|---|---|
| Name | TeamIn: Connect Your Team (the app record was created as "TeamIn (0ea6ba)"; rename it). Home-screen name stays "TeamIn" |
| Subtitle (30) | Team schedule, chat and gear |
| Bundle ID | com.jdinnovations.teamjoined |
| SKU | teamin-ios |
| Primary category | Sports |
| Secondary category | Social Networking |
| Content rights | Does not contain, show or access third-party content (members post their own) |
| Copyright | 2026 JD Innovations |

## URLs

| Field | Value |
|---|---|
| Support URL | https://jointeamin.com/support |
| Marketing URL | https://jointeamin.com |
| Privacy Policy URL | https://jointeamin.com/privacy |

## Promotional text (170, editable any time)

Practices, games, team chat and a gear marketplace in one app. Join your team with a code and never miss a
schedule change again.

## Description

TeamIn keeps your team in one place: the schedule, the conversation, and the gear.

SCHEDULE
- See every practice and game for all your teams, with map, weather and who's going
- Answer Going, Maybe or Not going in one tap, with guests, waitlists and sign-up slots
- Repeating events, attendance, scores and a season record for organizers
- Reminders before every event, a Lock Screen countdown, and calendar sync

TEAM CHAT
- Group chats for every team, plus direct messages
- Photos, reactions, read receipts and meet-up spots
- Announcements and shared files from coaches and organizers

MARKETPLACE
- Buy and sell sports gear with people nearby
- Offers and chats tied to each listing; you arrange payment and pickup in person
- Find coaches offering lessons

BUILT FOR TEAMS
- Join with a code, an invite link or a QR code
- Admin and co-manager roles for coaches and organizers
- Find players and coaches near you (adults only, opt-in)

SAFE BY DESIGN
- Report and block from any message, profile, listing or group
- Reports are reviewed by people, usually within 24 hours
- No ads, no tracking, and you can delete your account at any time

## Keywords (100, comma separated, no spaces)

schedule,rsvp,practice,coach,league,roster,sports,club,game,soccer,pickleball,basketball,lessons

("team" and "connect" are already in the name and "chat" and "gear" in the subtitle; Apple indexes those, so they're left out here.)

## Screenshots

iPhone 6.9" only (1320 x 2868 portrait, or 1290 x 2796). Apple scales them for smaller iPhones. 3 to 10 images.
Suggested order: Home with Next up and weather, Schedule, an event (map, RSVP), group chat, Groups list,
Marketplace, a listing, Live Activity on the Lock Screen.

## App Privacy

Tracking: **No** (no data is used to track people across other companies' apps or websites; no ad SDKs, no
analytics). For every type below: **linked to the user**, **not used for tracking**, purpose **App Functionality**
(customer support emails: also **App Functionality**).

| Apple category | Data type | What it is in TeamIn |
|---|---|---|
| Contact Info | Name | Display name; name from Apple or Google sign-in |
| Contact Info | Email Address | Sign-in email |
| User Content | Emails or Text Messages | Chat messages, reactions, announcements |
| User Content | Photos or Videos | Chat photos, listing photos, profile photo, group covers, group files |
| User Content | Customer Support | Emails to support@jointeamin.com, reports filed in the app |
| User Content | Other User Content | Events, listings, offers, profile about/city/sports, directory bio |
| Location | Coarse Location | Approximate listing and directory areas (about 1 km); device location for weather is rounded before it leaves the phone |
| Identifiers | User ID | Account ID |

Not collected: Health, Financial Info, Purchases (no in-app purchases; promo codes aren't payments), Contacts,
Browsing or Search History, Usage Data, Diagnostics, Sensitive Info, Precise Location (event addresses are places,
not the user's location), Device ID (the push token isn't an advertising or device identifier).

## Age rating

Answer the questionnaire this way; the result should be 13+.

- Violence, sexual content, profanity, horror, drugs, gambling, contests: **None**
- Medical or wellness topics: **No**
- Unrestricted web access: **No**
- User-generated content: **Yes**
- Messaging and chat: **Yes**
- Advertising: **No**
- Parental controls: **No**
- Age assurance: **No** (the directory asks people to confirm they are 18+; it doesn't verify)
- Made for Kids: **No**

## Pricing and availability

Free. All countries, or start with the United States only. No in-app purchases.

## App Review information

- Sign-in required: **Yes**. Demo account: the App Review account (email and password entered here only, never in
  the repo). Created in Supabase as auto-confirmed with a password. Use a real inbox you control (for example
  review@jointeamin.com): the sign-in screen emails a code before offering the password, and mail to a made-up
  address bounces and hurts the sending domain's reputation.
- Contact: your name, phone, support@jointeamin.com.

### Notes for the reviewer

```
Sign in: on the first screen, enter the demo email in the Email field and tap Continue. On the next screen
("Check your email") tap "Use my password instead", just below Continue, and enter the password above. You
don't need the emailed code. Sign in with Apple and Sign in with Google are also on the first screen. The demo
account is already in a team with upcoming events, a group chat and a marketplace listing.

Where things are:
- Schedule: Schedule tab; open an event to answer Going / Maybe / Not going.
- Team chat: Messages button (top right on every tab).
- Reactions: long-press a message or photo for the emoji bar, or double-tap to like. Team announcements
  (team screen) take reactions too.
- Report or block: long-press any message (the actions are under the emoji bar), or use the ••• menu on a
  profile, listing, group or event.
  Reports go to our moderation team (reviewed within 24 hours); blocked users can't message you and their
  content is hidden.
- Content rules: users accept the Terms of Use and Community Guidelines before using the app; an
  objectionable-word filter blocks posts that break them.
- Account deletion: Me tab > Delete account (at the bottom). It erases the account and its data.
- Marketplace: members arrange payment and pickup in person. TeamIn processes no payments and has no
  in-app purchases.
- Weather data comes from Apple WeatherKit, with the Apple Weather attribution shown.
- The Lock Screen countdown (Live Activity) starts from an event screen within 8 hours of the start.
```

## Export compliance

Already answered in the build (`ITSAppUsesNonExemptEncryption: false`, HTTPS only). No question on upload.

## Steps

1. Make a fresh App Store build from your own terminal:
   `npx eas-cli@latest build --platform ios --profile production --auto-submit`
   Use a new build, not an older TestFlight one: a build shows the JavaScript it was built with on its first launch
   and only applies over-the-air updates on later launches, so App Review would see old code. The `production`
   profile listens on update channel `production`; from submission on, publish updates there
   (`eas update --channel production --environment production`). `--auto-submit` uploads the build to App Store
   Connect when it finishes.
2. App Store Connect > TeamIn: fill in the sections above, add screenshots, pick the build when TestFlight has
   processed it (about 15 minutes after upload).
3. Install from TestFlight and look it over.
4. Submit for Review.

After launch, JS-only changes ship with `eas update --channel production`; native changes need a new build and a
`version` bump.

## Update channels

- `preview`: ad hoc builds on test phones (`eas update --channel preview`).
- `testflight`: TestFlight builds (`eas update --channel testflight`). Store-signed, production Supabase.
- `production`: App Store builds (`eas update --channel production`).

A build only receives updates published for its own channel and runtime (`version` in app.json). If the TestFlight
build itself is submitted to the App Store, it stays on `testflight`; either publish there too, or point that
channel at the production branch: `eas channel:edit testflight --branch production`.
