# Team Joined — Product Requirements Document

**Status:** Draft v1 — for review
**Owner:** JD Innovations
**Platform:** Single Expo codebase targeting iOS (native) and Web (full consumer web app + admin dashboard), Android after iOS is complete

---

## 1. Overview

Team Joined is an expanded successor to TeamReach — a team/group communication app for sports, clubs, and groups. It keeps TeamReach's core (group messaging, schedules, join-by-code rosters) and adds three new pillars:

- A **customer-to-customer marketplace** for members to buy/sell/trade gear
- A **wallet** for discounts and promo codes
- A rebuilt **messaging system** on custom, self-hosted real-time infrastructure (not a third-party chat vendor)

It ships as **one Expo codebase** rendered to two surfaces: a native iOS app and a full consumer web app (via Expo's web/React Native Web target), sharing the same components, screens, and design tokens rather than being built as two separate apps kept in sync by hand. The web build additionally hosts an **admin dashboard** as role-gated routes.

The existing `jd-innovations/joined` GitHub repo (a Lovable-generated TanStack Start web app) is used as a **reference spec only** — for its Supabase messaging schema, token taxonomy, and feature scope. This project is a from-scratch Expo build (not a port of that codebase), and fully retires that repo rather than maintaining it alongside the new one.

## 2. Goals

- Ship an iOS app that matches or exceeds TeamReach's core team-management usefulness
- Add marketplace and wallet features without adding payment-processing liability (v1: users arrange their own payment)
- Avoid the design drift/inconsistency problems from past projects via an enforced design-token system from day one
- Build in an order that keeps every feature testable without an auth wall until the end

## 3. Target Users

- Coaches / team managers who create groups, post schedules, and moderate group chat
- Players / parents who join via group code, message, view schedules, and use the marketplace/wallet
- Individual buyers/sellers using the marketplace independent of any group (open C2C, not group-scoped)

## 4. Scope

### In scope (launch)
- Groups (create, join by code, roles, roster)
- Schedule (events, availability, reminders — carried over from TeamReach's core value)
- Messaging (group + direct, custom socket-based real-time, backed by Supabase for persistence)
- Marketplace (C2C listings — post, browse, search/filter; no in-app payment processing)
- Wallet (discount/promo codes, redemption tracking — not a real-money ledger)
- Settings: theme (system/light/dark) and font size (default/large/extra large)
- Native: Sign in with Apple, push notifications (APNs via Expo), Universal Links
- **Full consumer web app** — same feature set as mobile (groups, schedule, messaging, marketplace, wallet, settings), via Expo's web target, with simple fallbacks for native-only features (see Section 7)
- **Admin dashboard** (web-only, role-gated): wallet promo code issuance, user/group management (edit, remove, ban), marketplace moderation (remove listings, act on reports)

### Out of scope (launch), revisit later
- In-app purchases / StoreKit (payment processing for marketplace or digital goods)
- Real-money wallet balances or payouts
- Android build (planned after iOS reaches completion)
- Widgets / Live Activities (nice-to-have polish, not launch-blocking)
- Full native-fidelity maps/weather on web (simple fallback only, see Section 7)

## 5. Feature Requirements

### 5.1 Groups
- Create a group; generate a join code
- Join a group via code entry
- Roles: admin (coach/manager) vs. member (player/parent)
- Roster view per group
- *Reference:* existing repo has this UI shape already (mock data) — reuse as a data-shape checklist, not code.

### 5.2 Schedule
- Events tied to a group: time, location, map, weather
- **Event creation restricted to group admins** (same permission tier as roster management)
- **Registration**: admin sets an optional capacity when creating an event; members register with a quick Yes/No/Maybe response plus optional extra info (e.g. guest count, notes); once capacity is reached, further signups go to a waitlist
- Reminders
- *Reference:* existing repo's `schedule.index` / `schedule.$eventId` routes show the intended fields (mock data).

### 5.3 Messaging
- Group conversations and direct messages
- Real-time delivery via a **custom socket server** (not Supabase Realtime, not a third-party vendor)
- Message persistence and history in Supabase
- Reactions
- *Reference:* the existing repo's Supabase schema for this is the most complete part of the audit — `conversations`, `conversation_members`, `messages`, `message_reactions`, RLS-enabled, realtime-flagged. Reuse this table design as the starting schema; adjust fields as the custom socket layer requires.

### 5.4 Marketplace
- C2C listings: create, browse, search, filter, categories
- Listing detail with seller contact/handoff — **no in-app payment**; buyer and seller arrange payment between themselves
- Launch category scope: **sports equipment** only (sub-categories to be defined during the marketplace build phase)
- *Reference:* existing repo has only a placeholder stub here — no reusable logic.

### 5.5 Wallet
- Promo/discount codes tied to a user
- Redemption tracking (ledger of applied codes, not currency)
- Codes are **admin-issued only**, via the admin dashboard (web-only route) — the consumer app (mobile or web) only consumes/redeems codes, it doesn't create them

### 5.6 Reporting & Moderation
- Same rules for group messages and direct messages (no differentiated retention/moderation)
- Reporting exposed via a context menu (long-press on mobile, right-click/menu on web) on a message, not standalone UI chrome — keeps the interface clean
- Reports and marketplace listing removals are actioned via the admin dashboard

### 5.7 Settings
- Theme: System / Light / Dark
- Font size: Default / Large / Extra Large (multiplier on the type scale; Default respects OS Dynamic Type)
- Home for future account/profile settings

### 5.8 Auth (built last, intentionally)
- Sign in with Apple, backed by Supabase Auth (Sign in with Apple JS on web)
- A mock/stub user session powers all other features during development so no login wall blocks testing
- Real auth wired in as the final phase before launch hardening

### 5.9 Admin Dashboard (web-only, role-gated)
- **Wallet:** issue promo/discount codes
- **User & group management:** edit, remove, or ban users; edit or remove groups
- **Marketplace moderation:** remove listings, act on reports
- **Message moderation:** review reports raised via the context-menu reporting flow
- Gated behind an admin role on the same Supabase Auth system — not a separate login system

## 6. Design System

- **Visual direction:** monochrome UI (grayscale surfaces, text, borders, icons) so that user-generated photos (avatars, listing photos, group photos) are the only source of color and visually "pop."
- **Token architecture** (three layers, enforced — this is the fix for past design-drift problems):
  1. **Primitive tokens** — raw gray scale, spacing scale, type scale, radius scale
  2. **Semantic tokens** — purpose-mapped (`color.background.primary`, `color.text.secondary`, `color.surface.card`, etc.); components reference only these, never primitives directly
  3. **Component tokens** — added later once repeated patterns emerge (e.g., button variants)
- **Reference:** the existing repo already has a semantic layer worth mining for naming (`surface`, `on-surface`, `brand`, status colors) — reuse the *taxonomy*, not the oklch color values, since this app is monochrome rather than branded-color.
- **Enforcement:** single typed `tokens.ts`, lint rule or review discipline against raw hex/magic numbers in styles, shared primitive components (`AppText`, `Card`, etc.) that pre-apply tokens.
- **Font scaling:** every type token is a multiple of a `fontScale` value (Default 1x / Large ~1.15x / Extra Large ~1.3x, to be tuned on device); layouts must tolerate the largest scale without truncation, tested first on the most cramped screens (listing cards, chat bubbles).
- **Theme switching:** system/light/dark stored in the same context as font scale; persisted per user once auth exists, local before that.

## 7. Technical Architecture

- **Client:** React Native via Expo (managed workflow, custom dev client — see below), VS Code as IDE — **single codebase** targeting iOS and Web (React Native Web) simultaneously; Android after iOS
- **Backend/data:** Supabase (Postgres, Auth, Storage)
- **Real-time messaging:** custom Node/socket server (separate from Supabase), with Supabase used for message persistence/history; same socket layer serves both iOS and web clients
- **Platform-specific fallbacks:** anything with no web equivalent (native maps, WeatherKit, native context menu, push) uses Expo's per-platform file convention (`Component.ios.tsx` / `Component.web.tsx`) so the surrounding screen code stays shared:
  - **Maps on web:** simple fallback (static map image or embedded web map), not full MapKit fidelity
  - **Weather on web:** basic forecast display (a plain weather API call), not the native WeatherKit bridge
  - **Context menu on web:** right-click/dropdown menu with the same actions (report, react, copy, delete) as the native iOS menu
  - **Push on web:** deferred — web push is lower-priority and notably less reliable than APNs; revisit after launch
- **Admin dashboard:** web-only routes within the same Expo web build, gated by an admin role on the Supabase Auth session
- **Native capabilities (Apple Developer Program, iOS only):**
  - Sign in with Apple (also required if any other social login is ever added)
  - Push notifications via APNs, most simply through Expo's push service
  - Universal Links (requires an Apple App Site Association file hosted on a domain — **domain TBD**)
  - Widgets / Live Activities — deferred, nice-to-have
  - StoreKit/IAP — deferred, nice-to-have

## 8. Non-Functional Requirements

- Accessibility: honor OS Dynamic Type as the default font-size baseline; in-app picker as an override
- Layout resilience: no fixed-height text containers; must handle ~30% text growth at Extra Large
- Consistency: no component may bypass the token system with raw style values

## 9. Build Phasing (preference, to be detailed in the implementation plan)

- **UI-first, then backend wiring** — build and visually complete screens before connecting live data/sockets/auth
- Feature order: theme/settings system → groups → messaging → marketplace → wallet → push & universal links → auth (last)

## 10. Decisions (previously open questions)

- **Domain for Universal Links:** likely `joinnapp.com` or `joinn.app` — not finalized, but either works for the Apple App Site Association setup; confirm before wiring Universal Links.
- **Monochrome palette values:** left to design judgement during the theme-system build; no fixed brand accent mandated.
- **Marketplace category taxonomy:** sports equipment only at launch (single category domain, sub-categories to be defined during marketplace build).
- **Wallet promo codes:** admin-issued only, via a separate admin web dashboard (not user-generated, not automatically tied to partner brands at launch). Note: this implies an admin-facing surface outside the mobile app itself — worth scoping separately in the implementation plan.
- **DM vs. group message rules:** same retention/moderation rules for both. Both need a reporting mechanism, delivered via a context menu (long-press/tap) rather than dedicated UI chrome, to keep the interface clean.

---

*This PRD reflects decisions made through project discussion and an audit of the existing `jd-innovations/joined` repository. It is a draft for review — feedback welcome before the phased implementation plan is drafted.*
