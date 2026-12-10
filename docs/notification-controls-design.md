# Notification controls and a readable log

Admin → Notifications has two tabs. **Controls** lets admins pause push or email for everyone, by type or all at once.
**Log** lists every push and email from the last 90 days with the person's name, the team, what it said and the result.
Broadcasts to all users stay on the Broadcasts page (docs/messages-design.md).

## Decisions

- **Switches:** stored in `notification_switches`, one row per type (`key`) plus an `all` master row. `push` and `email` are
  booleans, or null where a type never uses that channel. Chat messages have no email, and the moderator alerts have no
  push.
- **Always on:** `sanction`, `appeal_resolved` and `report_resolved` have no row and ignore the master switch, because
  people must hear about actions on their own account. Broadcast tests (`broadcast_test`) also ignore it: they go only to
  the admin who sends one. The notify function's `ALWAYS_ON` set and `lib/notificationTypes.ts` must agree.
- **Who can change them:** admins only. RLS lets admins read the table. There are no write policies; the only writer is
  `admin_set_notification_switch(key, channel, on)`. It is SECURITY DEFINER, checks `app.is_admin()` (which needs
  two-step sign-in once that is required), updates only rows that exist and channels that aren't null, and is revoked
  from anon and public. Every change is written to `admin_activity` by `app.log_staff_change('always')`, and the
  Controls tab lists recent changes from there.
- **Where the check happens:**
  - `sendPush` and `sendEmails` in the notify function check the switches. This happens after people's own settings
    (push off, email off, categories, mute, blocks), so a Paused row means "this person would have received it".
  - A paused send isn't sent and isn't queued; it's logged with status `paused`.
  - Broadcasts follow the `broadcast` switch, and paused broadcast email isn't counted as failed.
  - The switches are cached for 15 seconds per warm instance.
- **If the switches can't be read:** everything is sent. A failed lookup must not silently stop safety and team
  notices. The error goes to the function log.
- **Not covered:** sign-in codes and password emails come from Supabase Auth.

## Log contents

`notification_log` gains four columns:

| Column | What it holds |
|---|---|
| `status` | sent, failed or paused. `ok` stays for older readers. |
| `title` | Clipped to 300 characters. |
| `body` | Clipped to 600 characters. |
| `group_id` | The team the notice is about. |

What gets logged:

- **Chat messages (user decision):** the title is "Chat message from <name>" and the body is null. Automatic listing
  lines are logged as "Listing update · <item>". The message text itself is never logged.
- **Moderator alerts** (report_filed, appeal_filed): only the subject is kept, since the details quote reports and
  appeals.
- **Other emails:** the subject is the title, and the email's lines are the body.

Retention and access:

- **Who can read it:** admins only, through RLS and the `admin_notification_log` view (security_invoker, filtered on
  `app.is_admin()`), which joins the person's display name and the team name.
- **Retention:** rows are deleted after 90 days by the existing prune job.
- **Account deletion:** `user_id` has no foreign key, so log rows outlive a deleted account until they're pruned. The
  view then shows no name. This is unchanged from before.
- **Privacy Policy:** updated (`lib/privacy.ts`) to say titles and text are kept for 90 days, and never chat text.

## Abuse and failure cases

- **A compromised admin pauses everything:** safety notices still go out, every flip is in the activity log, and admin
  actions need two-step sign-in.
- **An admin reads people's notices:** admins can already read the underlying data (announcements, events). Chat text
  is deliberately left out of the log.
- **Log growth:** a paused broadcast logs one row per would-be recipient. This is bounded by the audience and pruned
  after 90 days.
