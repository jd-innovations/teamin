# Admin dashboard: plan

Written 2026-11-27. A plan, not built yet. Today's dashboard (`app/admin/`, web only) covers moderation
and content: overview counts, promo codes, users, groups, marketplace, offers, directory, reports. This
plan turns it into the place you run TeamIn from: people, safety, communication, health and numbers.

## What "world class" means here

- **Everything that needs you is on one screen**, with a deadline. Reports due in 24 hours, failed
  notifications and broken jobs come to you; you don't go looking.
- **Any person, group or listing is one search away**, with its full history on one page.
- **Every admin action is recorded** and can't be edited afterwards, and admin accounts are better
  protected than member accounts.
- **You can talk to members**: a push, an email or an in-app banner, to everyone or a chosen audience,
  with a preview, a test send to yourself, scheduling and delivery numbers.
- **You see how the app is doing**: growth, activity, safety and delivery, as trends.
- **Fast to use**: search everything from one box (Ctrl+K), keyboard shortcuts in queues, saved filters,
  bulk actions, CSV export, desktop-first layout that also works on a phone.

## Information architecture

```
Home            needs attention, today's numbers, system status
Safety          report queue · word filter · bans and suspensions · appeals
People          search · person page · admins and roles
Community       groups · events · marketplace · offers · directory · promo codes
Messages        broadcasts · in-app banners · notification log · email log
Insights        growth · engagement · marketplace · safety · retention
System          health · jobs · app versions · feature switches · maintenance mode
Activity log    every admin action
```

## Phases

Sizes are rough: S about a day, M a few days, L a week or more. Each phase ships on its own.

### Phase 1. Foundation (M)

The base everything else stands on. Do first.

| Item | What it is |
| --- | --- |
| Admin roles | Owner (everything), Moderator (safety and community), Support (people lookup, no deletes), Analyst (read-only Insights). Checked in the database, not just hidden in the UI. |
| Two-step sign-in for admins | Supabase TOTP (authenticator app) required before any admin page or admin action. Session times out after a period idle. |
| Activity log | Append-only table: who, what, which record, when, before and after. Written by the database for every admin change, so nothing can skip it. Its own page with filters. |
| New shell | Sidebar with sections above, top search (Ctrl+K) across people, groups, listings and reports, breadcrumbs, desktop layout from 1024 px, phone layout below. |
| Data table component | Sort, filter, paginate, select rows, bulk actions, export CSV. Reused on every list. |

### Phase 2. Safety center (L)

| Item | What it is |
| --- | --- |
| One queue | Message, member, listing, group, event, announcement and file reports together. Due time (24 hours), oldest first, filters by category and type, assign to yourself, keyboard: J/K to move, R remove, B ban, D dismiss. |
| Evidence kept | A snapshot of the reported content is saved when the report is filed, so it can still be reviewed after the poster deletes it. |
| Reporter and offender history | Next to each report: how many reports this person has received and filed, previous actions. Repeat offenders stand out. |
| Suspensions | Time-limited suspensions (24 h, 7 d, 30 d) alongside permanent bans, with a reason the person sees. |
| Appeals | A banned or suspended person can appeal once; appeals land in the queue. |
| Word filter screen | Add, remove and change severity of words, with a test box ("would this be blocked?"). |
| Filter hits | Count of posts the filter blocked, by surface, to tune the list. |

### Phase 3. People (M)

| Item | What it is |
| --- | --- |
| Search | By name, email, or id, with filters (banned, admins, new this week, directory listed). |
| Person page | Profile, groups and roles, listings, reports received and filed, moderation history, terms accepted and when, devices registered for push, notification settings, last active, account age. |
| Actions | Suspend, ban, unban, make admin (Owner only), hide from directory, delete account (with typed confirmation), send a direct notice. |
| Notes | Private admin notes on a person, visible to admins only. |
| Data export | Download a person's data on request (privacy requests). |

No "sign in as this person": it's a strong abuse vector; the person page shows what you need.

### Phase 4. Messages (L)

| Item | What it is |
| --- | --- |
| Broadcasts | Write once, send as push, email or both. Audience: everyone, iPhone users, web users, a group, people near a place, new members, inactive for N days. Shows the audience size before sending. |
| Safety rails | Preview on a phone mockup, test send to yourself, schedule for later, a confirmation with the number of people, sending in batches with a stop button. Honors each person's push and email settings. |
| Kinds of message | Service announcements (outages, policy changes) go to everyone. Promotional messages need an unsubscribe link and a separate opt-in setting (US CAN-SPAM rules), so they're off until you decide to use them. |
| In-app banners | A dismissible banner at the top of Home for everyone or an audience, with start and end dates. Good for "new feature" or "scheduled maintenance". |
| Notification log | Every push and email the app sends (message, announcement, event, report), with per-person delivery result from Expo receipts and Resend, and failures surfaced on Home. |
| Templates | Saved broadcast texts you reuse. |

### Phase 5. Insights (M)

First-party numbers only, computed from TeamIn's own database; no outside analytics (matches the
Privacy Policy).

| Item | What it is |
| --- | --- |
| Activity tracking | A `last_active_at` per person, updated at most hourly when the app is open. Daily, weekly and monthly active people come from it. Needs one line in the Privacy Policy. |
| Growth | Sign-ups per day and week, accounts deleted, sign-in method (Apple or email), iPhone vs web. |
| Engagement | Messages per day, events created and RSVPs, active groups, announcements. |
| Marketplace | New listings, sold, offers made and accepted, time to sale, by category. |
| Safety | Reports per day, time to resolve, actions taken, filter hits, bans. |
| Retention | Of people who joined in a week, how many are still active 1, 4 and 12 weeks later. |
| Charts | Line and bar charts in the monochrome tokens, date range picker, compare to the previous period, CSV export. |

### Phase 6. System (M)

| Item | What it is |
| --- | --- |
| Health | Push and email delivery rate (24 h), edge function errors (notify, weather, calendar, delete-account), weather quota used this month, storage used per bucket. Green, yellow, red. |
| Jobs | The hourly listing lifecycle job: last run, result, next run. |
| App versions | Which app versions and over-the-air updates people are on. |
| Feature switches | Turn features on or off without an update (for example the marketplace or the directory), stored in the database and read by the app at launch. |
| Maintenance mode | A switch that shows members a "back soon" screen while admins can still sign in. |
| Categories | Edit marketplace categories. |

## How it's built

- **Same codebase**, under `app/admin/`, web only, behind the existing admin check plus the new role and
  two-step checks. One sign-in, one deploy, the same design tokens. Charts and big tables are web-only
  components (`*.web.tsx`), since the dashboard never runs on iPhone.
- **Rules live in the database**: role checks in RLS policies and `SECURITY DEFINER` functions, the
  activity log written by triggers, broadcasts sent by an edge function with the service role. The
  dashboard UI never gets more access than the database allows.
- **New pieces**: tables for roles, activity log, notes, suspensions and appeals, broadcasts, banners,
  notification log, feature switches; a `broadcast` edge function; a nightly job that rolls up daily
  numbers so Insights stay fast; one chart library for the web (to be chosen in Phase 5).
- **Security review** (rafter) on each phase: roles, broadcasts and the activity log are all real
  security surface.

## Decisions (2026-11-27)

1. **Roles: Admin now, moderators later.** Phase 1 builds two site roles: **Admin** (everything) and
   **Moderator** (safety queue, community content, people lookup; no role changes, no account deletion,
   no broadcasts). "Moderator", not "manager": group co-managers already use that word. Support and
   Analyst roles can be added later without schema changes.
2. **Promotions and announcements both.** Rules that come with promotions:
   - A separate "Offers and news" setting in Me, **off until the person turns it on** (Apple App Review
     4.5.4: promotional push needs explicit opt-in in the app, with a way to opt out). Service
     announcements don't need it.
   - Every promotional email has a working one-click unsubscribe and the sender's postal address (US
     CAN-SPAM). A business mailing address is needed before the first promotional email.
   - Promotions are labeled as such in the broadcast composer and the notification log.
3. **Two-step sign-in required for every admin and moderator.** Set up an authenticator app on first
   visit to the dashboard; admin pages and admin database actions refuse sessions without it.
4. **Order:** 1 → 2 → 4 → 3 → 5 → 6.
