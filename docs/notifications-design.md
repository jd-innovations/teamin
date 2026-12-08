# Notifications

Every push and email TeamIn sends, who gets it, and the rules around it. Server code: `supabase/functions/notify`
(`index.ts` builds and sends, `email.ts` is the shared email layout). Settings: Me > Notifications
(`app/settings/notifications.tsx`, `lib/notificationPrefs.ts`).

## Choices people make

| Switch | Column | Covers |
|---|---|---|
| Push notifications | `user_settings.push_enabled` (also stored on the device) | every push |
| Email updates | `email_enabled` | the email fallback below, and announcements sent with "Email everyone" |
| Messages | `notify_messages` | chat messages people write |
| Team updates | `notify_team` | events created, changed, cancelled; announcements; new members (to group admins) |
| Marketplace | `notify_marketplace` | offer steps and listing status lines in listing chats; expiry reminders |
| Offers and news | `marketing_opt_in` | promotional broadcasts (off by default, consent time stored) |

Categories filter push and email alike. They never apply to safety and account notices (report decisions,
suspensions, bans, appeal decisions) or to service broadcasts. Muting a chat silences its messages; announcements
ignore chat mute on purpose. Blocking always wins: nobody is notified about someone they blocked.

## What is sent

| Trigger | To | Push | Email fallback | Category |
|---|---|---|---|---|
| Chat message (text, photo, spot) | chat members not muted, not viewing, not blocking | "Name" / "Name in Group" / "Name · Listing" | no | messages |
| Offer step, listing status line | the other side of a listing chat | "Name · Listing" / status lines titled with the listing | no | marketplace |
| Announcement | group members | yes | yes | team |
| New event or series | group members | yes | yes | team |
| Event time or place changed | group members | yes | yes | team |
| Event cancelled (one date, or "this and following") | group members | "Cancelled: Title" | yes | team |
| Organizer taps Remind (once a day per event) | members who haven't answered | "Are you going?" | yes | team |
| Team auto-reminder (cron, 2 days before or 1 day before "Answer by"; Going / Can't go buttons) | members who haven't answered | "Are you going?" | yes | team |
| Someone asks to join a team that approves members | team admins | "Join request · Team" | yes | team |
| Join request approved (declined: Activity only) | the person who asked | "You're in: Team" | yes | team |
| Someone joins a group | group admins | "New member · Group" | yes | team |
| Listing expires in 7 days | seller (lesson wording for coaches) | yes | yes | marketplace |
| Report reviewed | reporter | yes | yes | always |
| Suspension, ban, appeal decision | that person | yes | yes | always |
| New report, new appeal | moderation inbox | — | email only | staff |
| Broadcast | chosen audience | by channel | by channel | service / promotion |

The email fallback goes to people push can't reach (no iPhone token, or push off) who left email on. Chat messages
never email, so an inbox can't flood. `@example.com` addresses are never emailed.

Promo code redemptions no longer push: the person just redeemed the code on screen. The `wallet_redemption` trigger
still fires; the function ignores it.

## Cancelled events

`delete_event()` removes the rows, so the function can't re-read them. A statement-level trigger on `events`
(`events_record_cancellation` → `app.on_events_removed`) writes one `event_cancellations` row per group per delete,
naming the next upcoming date and how many upcoming dates went; that row's insert calls `app.notify('event_cancelled')`.
It skips past events, deletes with no signed-in user (jobs, account erasure), deletes caused by a group being deleted,
and callers who don't manage the group. `event_cancellations` is service-role only (RLS on, no policies or grants).

## Activity

Every notice above except chat messages and staff alerts is also saved to the person's Activity list (bell in the
header), whatever their push, email or category settings. See `docs/activity-design.md`.

## App icon badge

Every push carries `badge` = the recipient's unread messages (`unread_counts_service`, counted like the inbox:
muted, archived, deleted and blocked senders left out) plus unread activity. The app sets the same total whenever
either count changes and on every return to the app (`lib/activity.tsx`, `lib/appBadge.ts`, iOS only).

## Email layout

`email.ts` `renderEmail()`: a white card on a light gray page with the TeamIn logo at the top of the card (a dark badge PNG with
its own background, served from `https://jointeamin.com/brand/teamin-email-badge.png`; mail apps' dark modes darken
the card but never recolor images, so a logo on white showed as a white box in Gmail), a
heading, paragraphs, an optional "Open in TeamIn" button, a hidden inbox preview line, small print, and a plain-text
part. All member text is escaped; only http(s) links become links. Small print by kind (`FOOTERS`): member notices
explain why the email came and point to Me > Notifications; account notices, staff alerts and service broadcasts have
their own line; promotions add the mailing address and an unsubscribe link (plus List-Unsubscribe headers).

## Sign-in emails

The code emails come from Supabase Auth, not this function. Branded templates generated from the same layout are in
`supabase/templates/` (see the README there); they're pasted into the Supabase dashboard by hand.
