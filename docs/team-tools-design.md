# Team tools: design and security decisions

Nine features that close the gap with team-admin apps such as TeamReach (see the comparison of
2026-11-23). This document records what each feature stores, who can read and write it, and the
security decisions made before building. Build order: 8, 1, 2, 3, 7, 4, 9, 5, 6. Role checks come
first because everything else depends on them.

## Roles (feature 8: co-managers)

- `group_role` gains `manager`. Admins keep everything they have. Managers run the schedule:
  create and delete events, repeating series, attendance, scores, sign-up slots, announcements and
  group files. Managers can't edit group settings, remove members or change roles.
- One helper, `app.can_manage_group(group)`, returns true for admin or manager. Every new policy and
  RPC goes through it; events policies switch from `is_group_admin` to it.
- Only admins change roles, through the existing "admins can change roles" policy on
  `group_members`. The roster shows "Make co-manager" / "Remove co-manager" to admins only.
- Role comes from `group_members` on the server, never from the client.

## Feature 1: repeating events

- Each occurrence is a normal `events` row with a shared `series_id`, so RSVPs, attendance,
  reminders and the calendar feed all work per occurrence with no extra logic.
- The client works out occurrence times in the device's local time zone, which keeps "6 PM every
  Tuesday" at 6 PM across daylight-saving changes. It sends them to
  `create_event_series(details, starts[], ends[])`. The server checks: caller can manage the group,
  1–52 occurrences, strictly increasing, all within 366 days of the first, and ends after starts.
  Everything is inserted in one transaction.
- Deleting: managers can delete one occurrence or "this and following" (`delete_event_series_from`).

## Feature 2: attendance

- `event_attendance(event_id, user_id, status present|absent, marked_by, marked_at)`.
- Written only through `set_attendance(event, user, status)`: caller manages the event's group, the
  person is a member, and the event has started. Status null clears the mark.
- Read: managers see everyone's marks; members see only their own. Attendance of children is
  personal data and isn't shown to other parents.

## Feature 3: scores

- `events.opponent` (≤ 80 chars), `events.score_us`, `events.score_them` (0–999), for games only.
  Written through `set_event_result`; managers only.
- Season record (wins, losses, ties) is computed from games with both scores. Members can read it
  (same as events).

## Feature 7: sign-up slots

- `event_slots(id, event_id, label ≤ 60, spots 1–50, position)` created and deleted by managers.
- `event_slot_claims(slot_id, user_id)`; members claim and release their own claim through
  `claim_slot` / `release_slot`, which lock the slot row so spots can't be oversubscribed. At most
  20 slots per event. Generic labels cover snacks, volunteers and carpool seats.

## Feature 4: announcements

- `announcements(id, group_id, author_id, body ≤ 1000, created_at)`. Posted only by managers
  through `post_announcement` (also limited to 10 per group per day). Members read their groups'
  announcements. The newest one shows pinned at the top of the group screen.
- Push goes to every member except the author, **including people who muted the group chat**,
  because that's the point. It still skips people who turned push off or blocked the author.
- **Email everyone** (`email_all`, migration 20261202000001): the poster can also email the announcement to every
  recipient who allows email (`email_enabled`) and team updates, push or not. One email per person from TeamIn's
  address, no Reply-To, so neither the organizer's nor members' addresses are shared; the footer says replies aren't
  read and how to stop them. At most 3 emailed announcements per group per day (`announcement_email_limit`, 54000),
  500 recipients per announcement. Replies by email (an inbound relay into a DM) were considered and deferred.

## Feature 9: email fallback

- Emails go only for announcements and new events (one email per new series, not per occurrence).
  No email for chat messages: too noisy.
- Recipients: members with no iOS push token, or with push turned off, who haven't turned off
  "Email updates" (`user_settings.email_enabled`, default on, toggle in Me).
- Sent from the `notify` edge function through Resend's HTTP API. The API key is a Supabase
  function secret (`RESEND_API_KEY_TEAM_IN`, or `RESEND_API_KEY`), never in the app. With no key set, email is skipped. Sending
  needs a verified domain in Resend (still to do: pick the domain).
- Addresses are read with the service role inside the function and never returned to clients.
  Group names, titles and announcement text are HTML-escaped. Every email links to Me to turn
  emails off.

## Feature 5: calendar sync

- Each person can create a private subscription link: `https://jointeamin.com/calendar/<token>`.
  `vercel.json` proxies it (token must match `[A-Za-z0-9_-]{43}`) to the edge function at
  `/functions/v1/calendar?t=<token>`, so the Supabase host never shows. Links made before
  2026-11-27 use the function URL directly and still work. Vercel request logs now also see the
  path, like Supabase's logs already saw the query string. The
  token is 32 random bytes (base64url) from the database's CSPRNG. Only its SHA-256 hash is stored
  (`calendar_feeds`). The raw token is returned once, when created or reset.
- The `calendar` edge function is public, since calendar apps can't send a login. It hashes the
  token, finds the user, and returns events from the user's groups, 30 days back to a year ahead,
  as an `.ics` file. Banned users and unknown tokens get 404.
- Accepted risk: the link is a bearer secret. Anyone with it sees that person's schedule (titles,
  places, times), nothing else, read-only. "Reset link" revokes the old one immediately.
- ICS text fields are escaped (backslash, comma, semicolon, newlines), so an event title can't
  inject calendar properties.

## Feature 6: group files

- Private bucket `group-files`, path `<group_id>/<random uuid>.<ext>`. The client's file name is
  only stored as display text, never in the path. 10 MB limit; PDF, JPEG, PNG and WebP only,
  enforced by the bucket. The app also checks the file's own signature before uploading.
- `group_files(id, group_id, storage_path, name ≤ 120, content_type, size_bytes, uploaded_by,
  created_at)`. Managers upload and delete; members read.
- Opened through 1-hour signed URLs: photos in the app's full-screen viewer (a resized copy), PDFs in the browser. A
  photo's menu has Open in browser, for saving the original. Files are served from the Supabase domain, not the app's. No
  SVG or HTML is accepted, so nothing can run script.
- Choosing a PDF on iPhone needs expo-document-picker, a native module. Until the next build, iOS
  offers photos only; web can pick PDFs right away.

## Threat model (STRIDE, short)

- **Spoofing:** every write is an RPC or policy keyed on `auth.uid()`. The calendar token is the
  only non-session credential; it's hashed, revocable and read-only.
- **Tampering:** clients can't write role, attendance, scores, claims or announcements directly.
  Only RPCs with role checks can.
- **Repudiation:** attendance stores `marked_by`; announcements and files store the author.
- **Information disclosure:** attendance is manager-only beyond your own; emails never reach
  clients; files are private with short signed URLs; the ICS feed covers only the token owner's
  groups.
- **Denial of service:** caps on series length (52), slots (20 per event), announcements (10 a day
  per group), file size (10 MB) and email triggers (announcements and new events only).
- **Elevation of privilege:** managers can't change roles or remove members; only admins can, and
  only within their own group.
