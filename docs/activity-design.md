# Activity

A list in the app of the notices TeamIn sent you, so a push you missed, swiped away or turned off can be found later.
Opened from the bell beside Messages in every tab header and on Home.

## What's in it

Every notice the notify function sends except chat messages (those are in Messages, with their own unread count):

| Kind | Notices |
|---|---|
| team | announcements; events created, changed, cancelled; new members (to group admins) |
| marketplace | listing expiry reminders. Offer steps and listing status lines stay in the listing chat |
| account | report outcomes, suspensions and bans, appeal decisions |
| news | TeamIn broadcasts (service notices to everyone; promotions only to people who opted in) |

Rows are written for the whole audience of a notice, whatever their push, email or category settings: those decide
what interrupts someone, not what they can look up later. Blocks still apply (the audience already leaves out people
who blocked the author). Staff alerts (new reports, new appeals) go to the moderation inbox and are not activity.

## Data

`public.activity`: `user_id` (cascades from `profiles`, so account erasure removes it), `kind`, `event`, `title`, `body`,
`url`, `dedupe`, `created_at`, `read_at`. Migration `20261201000001_activity.sql`.

- **Who writes:** only the notify edge function (service role), in `recordActivity()` before it sends the push, so
  the icon number on that push already counts the new row. Members have SELECT only; INSERT, UPDATE and DELETE are
  revoked, so nobody can plant a fake notice in someone else's list (or their own).
- **Who reads:** RLS `user_id = app.current_user_id()`. Admins have no policy here; the notification log is the staff
  view of what was sent.
- **Read state:** `mark_activity_read(p_before)` (SECURITY DEFINER, caller's rows only) marks rows up to the newest one
  the screen showed, so a notice that lands while the list is open stays unread.
- **Links:** `url` must be an in-app path (check constraint, same charset as `isInAppLink`); the screen checks again
  before navigating.
- **Duplicates:** `unique (user_id, dedupe)` with insert-or-ignore, so a repeated call can't double a row.
- **Live updates:** an AFTER INSERT trigger sends `activity` with only the row id on the private `user:{id}` topic (RLS on
  `realtime.messages` already limits it to that person). lib/messages owns that channel and re-emits through
  `lib/userEvents`; lib/activity then re-reads the unread count through RLS.
- **Retention:** 90 days (`activity-prune` cron job, `app.prune_activity()`).
- **Text:** copies of text that already went out by push or email, after the word filter ran on the original. If staff
  later remove the original (an announcement, say), the copy stays until it ages out, the same as a push already on a
  lock screen.

## App icon number

Unread chat messages plus unread activity. The server puts it on every push (`unread_counts_service`, now counting
both); the app sets the same total whenever either count changes and on every return to the app (`lib/activity.tsx`),
so a stale number from a push is corrected as soon as the app opens.

## App

- `lib/activity.tsx`: `ActivityProvider` (inside `MessagesProvider`), `useActivity()` with `unread`, `list(before)`,
  `markRead(before)`. Supabase and mock repositories, like the other data layers.
- `app/activity.tsx`: newest first, 40 per page, pull to refresh, highlighted new rows with a dot, tap opens the
  linked screen. Opening the screen marks what it showed as read. Footer links to Me > Notifications.
- Bell: on iOS the bell and Messages share one Liquid Glass capsule, as native bar items with a shared background in
  tab headers (`TabStack`) and in SwiftUI on Home (`HomeHeaderActions`); `HeaderActivityButton` on web.
