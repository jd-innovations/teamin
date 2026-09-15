# Team Joined — Implementation Plan

**Status:** Draft v2 — for review
**Companion to:** Team Joined PRD v1
**Approach:** UI first per phase, backend wiring second, auth last overall. Single Expo codebase targeting iOS + Web simultaneously; Android after iOS.

---

## 0. Architecture call-outs before Phase 1

**A. Native modules force a custom dev client.** Native context menus and Apple Maps/WeatherKit require native code Expo Go can't run:

- **Maps (iOS):** Apple's native MapKit (via `react-native-maps` with the Apple provider, or `expo-maps`) needs native linking.
- **Weather (iOS):** Apple's **WeatherKit** has no mature Expo/RN wrapper — needs a small custom native module (Swift), plus its own entitlement enabled in your Apple Developer account.
- **Context menu (iOS):** a *clean, native* long-press menu (report, react, copy, delete) uses iOS's native `UIMenu` via a native-backed library (e.g., `react-native-ios-context-menu`) or a small custom module.

So instead of Expo Go, the project uses **Expo's custom dev client** (`expo-dev-client` + `expo prebuild` / EAS Build) from the first scaffold. You still write JS/TS and run `expo start` — the dev client is just a custom-built app instead of the App Store's Expo Go, and EAS/Xcode builds enter the loop earlier than usual.

**B. One codebase, two rendered surfaces.** The same Expo app also targets **Web** via React Native Web — same screens, same components, same `theme/tokens.ts`. Anything with no web equivalent gets a platform-specific file:

| Feature | iOS | Web |
|---|---|---|
| Maps | Native MapKit | Static map image / embedded web map |
| Weather | WeatherKit bridge | Basic forecast via a plain weather API |
| Context menu | Native `UIMenu` (long-press) | Right-click/dropdown menu, same actions |
| Push | APNs via Expo | Deferred post-launch |
| Sign in with Apple | Native | Sign in with Apple JS |

Handled via Expo's `Component.ios.tsx` / `Component.web.tsx` file convention — the surrounding screen stays one shared file.

**C. Admin dashboard is web-only, role-gated.** Not a separate app or login system — extra routes in the same web build, visible only to users with an admin role in Supabase Auth. Covers wallet code issuance, user/group management, and marketplace/message moderation (see Phase 6.5).

---

## Phase 1 — Foundation & Theme System

**UI**
- Expo project scaffold (custom dev client, web target enabled, TypeScript, folder structure: `app/`, `components/`, `theme/`, `lib/`)
- Navigation shell: tab bar (mobile) / top or side nav (web) matching the four core areas (Groups, Schedule, Messages, Marketplace) plus Wallet and Settings entry points
- `theme/tokens.ts`: primitive tokens (gray scale, spacing, type scale, radius) + semantic tokens (`color.background.primary`, `color.text.secondary`, etc.), monochrome palette per PRD (best-judgement gray/accent values) — shared by iOS and web, no separate stylesheet
- `ThemeContext` (system/light/dark) and `FontScaleContext` (default/large/extra-large), both reading OS Dynamic Type as the default baseline on iOS
- Shared primitives: `AppText`, `Card`, `Screen` — pre-wired to tokens so no screen touches raw hex/pixel values, and render correctly on both surfaces
- Settings screen UI: theme picker, font-size picker
- Mock/stub user session so every later phase is testable without auth

**Backend**
- None yet — theme/font-scale preference stored locally (e.g. `expo-secure-store` on iOS, local storage on web) until Phase 8 migrates it to a per-user Supabase row

**Exit criteria:** app runs on a real iOS device via the custom dev client *and* in a browser via the web target, theme and font size visibly change every screen on both, no raw style values in components.

---

## Phase 2 — Groups

**UI**
- Group list, group detail, roster, create-group flow, join-by-code entry — shared across iOS and web, no platform-specific work needed here
- Built against mock data shaped like the reference repo's `groups`/`members` model

**Backend**
- Supabase tables: `groups`, `group_members` (role: admin/member), join-code generation/lookup
- RLS scoped to group membership (using the mock session's user id until real auth lands)
- Wire UI to live queries

**Exit criteria:** a user can create a group, get a join code, and another (mock) user can join by code and appear on the roster — all backed by Supabase, working identically on iOS and web.

---

## Phase 3 — Schedule (+ Maps & Weather)

**UI**
- Event list, event detail, availability response UI, reminders UI
- Event creation flow (admin-only): title, time, location, optional capacity
- Registration UI: quick Yes/No/Maybe plus optional extra info (guest count, notes); waitlist state once capacity is hit
- Event location: **Apple MapKit** native view on iOS (`Location.ios.tsx`); static map image or embedded web map on web (`Location.web.tsx`)
- Event weather: **WeatherKit** bridge on iOS (`Weather.ios.tsx`); basic forecast via a plain weather API on web (`Weather.web.tsx`)

**Backend**
- Supabase tables: `events` (incl. optional `capacity`), `event_responses` (response + extra-info fields + waitlist flag), tied to `groups`
- Reminders: local notifications initially; ties into the push system properly in Phase 7 (iOS only at launch — web push deferred)

**Exit criteria:** on iOS, an event shows its location on a real native map and a live WeatherKit forecast; on web, the same event shows a simple map image and a basic forecast. Members can mark availability on both.

---

## Phase 4 — Messaging (+ native context menu)

**UI**
- Conversation list, chat screen, message bubbles, reactions — shared layout across iOS and web
- Context menu on message actions (report, react, copy, delete): native `UIMenu` on long-press for iOS (`MessageMenu.ios.tsx`), right-click/dropdown with the same actions on web (`MessageMenu.web.tsx`) — same options and behavior either way, per PRD (no differentiated rules for group vs. direct)
- Reporting flow triggered from that same menu on both platforms, no separate report button/UI

**Backend**
- Supabase schema reused from the audited reference repo: `conversations`, `conversation_members`, `messages`, `message_reactions` (RLS, replica identity already modeled there — adapt as needed)
- **Custom socket server** (Node) for real-time delivery, deployed separately (e.g. Fly.io/Railway); same socket layer serves both iOS and web clients, Supabase remains the persistence/history layer
- Reports stored in a new `message_reports` table, surfaced later in the admin dashboard (Phase 6.5)

**Exit criteria:** two mock users can message in real time via the custom socket layer on both iOS and web, with the equivalent menu for reactions and reporting on each.

---

## Phase 5 — Marketplace

**UI**
- Listing feed, category filter (sports equipment only at launch, with room for sub-categories), listing detail, create-listing flow with photo upload — shared across iOS and web
- No payment UI — listing detail simply surfaces a way to contact the seller; buyer/seller arrange payment themselves

**Backend**
- Supabase tables: `listings`, `listing_categories`, images via Supabase Storage
- Search/filter queries

**Exit criteria:** a user can post a sports-equipment listing with photos and another user can browse/filter and view it, on iOS or web.

---

## Phase 6 — Wallet

**UI**
- Redeem-code entry screen, redemption history — shared across iOS and web

**Backend**
- Supabase tables: `promo_codes` (admin-issued), `wallet_redemptions`

**Exit criteria:** a promo code issued via the admin dashboard (Phase 6.5) can be redeemed in-app and shows up in redemption history, on iOS or web.

---

## Phase 6.5 — Admin Dashboard (web-only)

**UI**
- Web-only routes, gated by an admin role check on the Supabase Auth session — not a separate login
- **Wallet:** create/issue promo codes, view redemption stats
- **User & group management:** view, edit, remove, or ban users; edit or remove groups
- **Marketplace moderation:** view and remove listings, act on marketplace reports
- **Message moderation:** review reports raised via the context-menu reporting flow (Phase 4), with ability to remove messages or act on the reporting user

**Backend**
- Extends the same Supabase tables from prior phases (`promo_codes`, `groups`, `listings`, `message_reports`, etc.) with admin-scoped RLS policies (role check rather than ownership check)
- No separate backend service — same Supabase project, additional policies and queries

**Exit criteria:** an admin-role user can issue a wallet code, remove a flagged listing, and act on a reported message, all from the web dashboard; a non-admin user cannot reach these routes.

---

## Phase 7 — Push Notifications & Universal Links

- Push: Expo push service wrapping APNs on iOS; triggers for new messages, group invites, wallet redemption confirmations (web push deferred per PRD)
- Universal Links: Apple App Site Association file hosted at the eventual domain (`joinnapp.com` or `joinn.app` — pending final decision) so shared group/listing links open directly in the iOS app (on web, the same links just work as normal URLs since the web app already serves those routes)
- Wire local reminders (Phase 3) over to real push where appropriate

**Exit criteria:** on iOS, a background push notification opens the correct screen and a shared link opens the app instead of a browser (once domain is finalized); on web, the same shared link opens the corresponding page directly.

---

## Phase 8 — Auth (Sign in with Apple)

- Sign in with Apple wired through Supabase Auth on iOS; **Sign in with Apple JS** on web — same Supabase Auth backend, replacing the mock session used since Phase 1
- Migrate locally-stored settings (theme, font scale) to a per-user Supabase row
- Tighten all RLS policies from "mock user id" placeholders to real `auth.uid()` checks across groups, messages, marketplace, wallet, and admin routes

**Exit criteria:** real sign-in required to use the app on either surface; all data properly scoped per authenticated user; admin role check enforced on dashboard routes.

---

## Phase 9 — Hardening & Launch Prep

- Accessibility pass at Extra Large font size across every screen (listing cards, chat bubbles specifically flagged in the PRD as cramped) — iOS and web
- Dark/light/system QA across all screens, both surfaces
- Web-fallback QA: confirm the simplified map/weather views read clearly and don't look like broken native features
- App Store requirements (iOS): privacy nutrition labels, Sign in with Apple compliance, WeatherKit/MapKit entitlement checks
- Web deployment: choose a host (e.g. Vercel/Netlify) for the Expo web build and admin dashboard
- TestFlight build via EAS (iOS); production web deploy

---

## Open dependencies to resolve before/during the plan

- **Domain decision** (`joinnapp.com` vs `joinn.app`) — blocks Universal Link setup in Phase 7, and is also the domain the web app/admin dashboard would live on
- **WeatherKit entitlement** — confirm it's enabled on the Apple Developer account before Phase 3 starts
- **Web weather API choice** — pick a plain (non-Apple) weather API for the web fallback in Phase 3

---

*This plan assumes UI-first, backend-second within each phase, and auth last overall, per your stated preference, with every consumer-facing phase covering both iOS and web from the start. Feedback welcome before work begins on Phase 1.*
