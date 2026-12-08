# Remind people who haven't answered

Change 2 from the flow research (mock-up: "Change 2: Remind" page of the canvas). On an upcoming event, organizers
see "No answer yet (N)" (change 1). Under that list they get a **Remind N people** button. One tap plus a confirmation
sends each of those people one push ("Are you going?"), or an email if push can't reach them, plus an Activity row.
Once a day per event.

## Flow

```
[App: event screen, organizer] --rpc remind_unanswered(event_id)--> [Postgres, SECURITY DEFINER]
      checks: signed in, can_manage_group, not banned/suspended/terms, event upcoming, no reminder in 24 h
      computes recipients = roster - caller - anyone with an event_responses row - banned
      inserts event_reminders + event_reminder_recipients, then app.notify('event_remind', {id})
                         --pg_net + x-notify-secret--> [notify edge function, service role]
      re-reads the reminder (fresh < 5 min), event (still upcoming), recipients (still members, still unanswered),
      drops people who blocked the sender, Team notices off, push off; push via Expo, else email via Resend
      writes Activity rows (dedupe event_remind:<reminder id>)
[App] reads the newest reminder for the event (RLS: managers of the group) to show "Reminded today at h:mm"
```

Trust boundaries: app → database (the caller's JWT), database → notify (shared secret, ids only),
notify → Expo / Resend (server keys in function secrets).

## Decisions

| Question | Decided | Why / rejected |
| --- | --- | --- |
| Who can send | `app.can_manage_group(event.group_id)` checked inside the RPC, against the event row it loads | Same rule as every team tool. The client hides the button for members, but the server is the check. |
| Who receives | Computed on the server only; the RPC takes just the event id | Rejected: client sends a list of user ids (would let an organizer push anyone by id: BOLA). |
| Request shape | One argument, `p_event_id uuid`. No message text | The text is fixed, so there is nothing to moderate and no way to turn it into a spam channel. |
| Rate limit | One reminder per event per 24 h, whoever sends it (`remind_limit`, 54000). Event row locked `for update`, so two organizers tapping at once can't both pass | Abuse cost is pushes and emails to other people. Per-event cap keeps it to at most one a day per person per event. |
| Team-wide cap | At most 10 reminders per team per day across all its events (`remind_group_limit`, 54000) | Without it, creating many events would turn into many pushes a day. Found in the code review. |
| Event state | Only before the start (`event_started`, P0027) | No point asking after the fact. |
| Empty list | `nobody_to_remind` (P0028), nothing written | Avoids an empty notice and a wasted daily slot. |
| Banned / suspended / terms | BEFORE INSERT `app.assert_not_banned()` trigger on `event_reminders` | Same place every other posting path is stopped. |
| Errors | Event not found and not a manager stay distinct (P0002 / 42501), like `update_event` | Event ids are random UUIDs, readable only by members; no new oracle. |
| Blocks | notify drops recipients who blocked the sender (same as announcements) | The blocked person must not be able to reach them through a reminder. |
| Settings | Team category (`notify_team`) filters push and email; push-off → email fallback; email-off → nothing | New notice types must pick a category (docs/notifications-design.md). Activity rows are written for everyone reminded who didn't block the sender. |
| Stale or replayed calls | notify ignores reminders older than 5 min, events already started, and people who answered or left meanwhile | Same freshness rule as the other notices. |
| Storage | `event_reminders(id, event_id, group_id, sent_by, created_at)` and `event_reminder_recipients(reminder_id, user_id)` | Both cascade from events and profiles, so account deletion and event deletion clean them up. Recipients are a child table (not a uuid array) for that reason. |
| Who can read the log | Managers of the group (SELECT policy). No client INSERT / UPDATE / DELETE grants | Members never see who was reminded, the same as the "No answer yet" names. |
| Content in push and email | Event title, short date/time, team name and the sender's display name. All already visible to recipients as members. Email text goes through `renderEmail`, which escapes HTML | No new data exposure. |
| Grants | EXECUTE on `remind_unanswered` to `authenticated` only (PUBLIC and anon revoked) | Per the CLAUDE.md rule for RPCs. |

## STRIDE

- **Spoofing**: identity is `auth.uid()` from the JWT. The notify call is authenticated by the Vault secret. Nothing new.
- **Tampering**: clients can't write the tables. The recipient list is computed in SQL, and notify re-reads every row.
- **Repudiation**: each reminder row records `sent_by` and server time. That is enough for "who sent it"; admins can query it.
- **Information disclosure**: the recipient list is readable only by managers. A recipient sees only that this organizer asked.
  Email addresses never leave the function, and each email goes to one person with no reply address.
- **Denial of service / cost**: at most one reminder per event per day and 10 per team per day. Recipients are bounded by the roster, and email
  fallback is capped at 200 like the other notices. Event creation is already rate-limited by the existing triggers.
- **Elevation of privilege**: members can't call it successfully (can_manage_group). Organizers can't target people
  outside their group or people who already answered.

Abuse twin: "An organizer nags the team" → capped at once a day per event. Repeat events each get their own
reminder, so a weekly series can mean one per week per person. Everyone can turn off Team notices, block the
organizer, or leave the team.

Residual risk accepted: times in push and email use the function's time zone (`EMAIL_TIME_ZONE`), like the other event
notices, with the zone name shown ("Thu 6:00 PM CST"), so a team elsewhere can tell.

## Automatic reminders and "Answer by" (Batch B, 2026-12-08)

- Teams have `groups.auto_remind` (admins and co-managers switch it with `set_group_auto_remind`). Existing teams start
  off, new teams on. The hourly cron job `auto-remind` runs `app.auto_remind_tick()` (SECURITY DEFINER, no client
  EXECUTE). It picks events whose reminder time (`app.auto_remind_at`: 1 day before the answer-by time, else 2 days
  before the start) fell in the last 2 hours, and writes an `event_reminders` row with `sent_by` null plus recipients
  (everyone on the roster who hasn't answered, not banned).
- Limits are shared with the button: no automatic reminder if any reminder for the event went out in the last 24 h,
  at most one automatic reminder per event ever, and the 10-a-day per-team cap. Events made after their reminder
  time are skipped, not reminded late.
- notify `event_remind` with no sender names the team ("Answer by Thu 10:00 AM CST." or "Tap to answer.") and skips
  the block check (there is no sender to block). Same Team category, push then email fallback, Activity row.
- `events.answer_days` (1–7, check constraint) is set only by managers: `set_event_answer_days(event, days,
  following)` (can_manage_group; with `following`, later dates of the same series), or the existing manager UPDATE
  policy on events. Members can still answer after the deadline; `responded_at` is written only by
  `respond_to_event` (server time), so "Late" can't be faked by the member. Changing an answer after the deadline
  also counts as late.

STRIDE additions: no new client-writable data beyond two manager-only settings; automatic pushes are bounded by the
same per-event and per-team limits; the cron function can't be called by clients.
