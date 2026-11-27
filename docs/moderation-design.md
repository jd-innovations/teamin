# Moderation: terms, content filter, report alerts and feedback

Written 2026-11-27. Covers App Review guideline 1.2 (user-generated content): users agree to terms that
don't tolerate objectionable content or abusive users, objectionable material is filtered, offensive
content can be reported and moderators respond quickly, abusive users can be blocked, and contact
information is published. Blocking and the first report types already existed (CLAUDE.md, "Safety").

## 1. Terms of Use and Community Guidelines

| Decision | Choice | Why |
| --- | --- | --- |
| Where the text lives | `lib/terms.ts` (one source, with `TERMS_VERSION`), rendered by `app/terms.tsx` | Same text in the app and at `https://jointeamin.com/terms` (the App Store listing links there). |
| Public page | `app/terms.tsx` sits outside both `Stack.Protected` groups | Readable signed out, on the web and from the sign-in screen. |
| Acceptance record | `user_terms (user_id, version, accepted_at)`, own row readable; written only by `accept_terms(p_version)` | The client can't backdate or pick a version: the RPC accepts only the current version and stamps server time. |
| Gate | Signed in but not on the current version → only `app/accept-terms.tsx` is reachable | One screen, shown once per version. |
| Server enforcement | `app.assert_not_banned()` (already on every content insert) also raises `terms_not_accepted` (P0021) when a signed-in user hasn't accepted the current version | A client that skips the screen (old build, direct API calls) still can't post. Jobs with no user (cron) are unaffected. |
| New version | Bump `TERMS_VERSION` in `lib/terms.ts` and `app.current_terms_version()` together | Everyone sees the screen again. |

Rejected: a `terms_version` column on `profiles` (profiles is column-granted and guarded; a separate
table keeps that surface unchanged).

## 2. Objectionable-text filter

| Decision | Choice | Why |
| --- | --- | --- |
| Where | Database triggers (`app.moderate_text`), BEFORE INSERT / UPDATE | Every client and API path goes through it; nothing to bypass. |
| List | `app.moderation_terms (term, severity)` in the `app` schema: no API exposure, no client grants | The list isn't downloadable. Moderators add words with SQL. |
| Severity | `hate` (slurs, hate terms): blocked everywhere, including chat. `profanity` (explicit or vulgar words): blocked in shared text only | Adults swearing in a private chat isn't a review issue; slurs anywhere are. |
| Shared text checked | listing title/description, group name/description, event title/notes/place/opponent, announcements, group file names, directory bio/area, profile about/city, display name (updates only) | Everything other members read outside a chat. |
| Chat | message body, hate terms only | |
| Matching | Lowercased, common digit/symbol swaps (0→o, 1→i, 3→e, 4→a, 5→s, @→a, $→s), each letter may repeat (`f+u+c+k+`), whole words with simple suffixes (s, es, ed, er, ers, ing) | Catches the usual dodges without matching inside other words ("class", "Scunthorpe"). Terms are letters only (check constraint), so patterns can't be malformed or slow. |
| Error | SQLSTATE P0020 `objectionable_content`; clients show "That includes language that isn't allowed on TeamIn. Edit it and try again." | Never echoes which word matched. |
| Sign-up | `profiles` is checked on UPDATE only | A name from Apple can't block account creation; renaming is checked. |

Rejected: a client-side filter (advisory only, and it would ship the list), third-party moderation APIs
(cost and sending private messages to another company).

## 3. Moderator alerts

New rows in `message_reports` and `content_reports` call `app.notify('report_filed', {kind, id})`.
`notify` re-reads the report (ignores it if older than 5 minutes) and emails `MODERATION_EMAIL`
(function secret; defaults to support@jointeamin.com) with the category, what was reported, the
details (escaped, clipped to 500 characters) and a link to `/admin/reports`. No reporter identity in
the email; the dashboard has it. Volume is bounded by the existing limit of 20 reports per person per
hour and one report per person per target.

## 4. Report categories

`report_category` enum: spam, scam, harassment, hate, sexual, violence, prohibited_item, impersonation,
other. A required `category` column on both report tables (existing rows: other). `ReportSheet` asks
for a category first, details optional; the stored `reason` is the details or the category label.
The admin queues show the category.

## 5. More things to report

`report_target` gains group, event, announcement and group_file, each with its own nullable column
and a check that exactly the matching one is set. `app.content_report_fill_seller()` (BEFORE INSERT,
SECURITY DEFINER) sets `reported_user_id` from the target row (group creator, event creator,
announcement author, uploader) and refuses (P0002, same as "not found") unless the reporter is a
member of that group, so ids can't be probed. One report per person per target.

Admin actions: groups already have an admin delete policy; new policies let site admins delete events,
announcements and group file rows, plus a storage policy for the group-files objects. Ban and dismiss
work as for other reports.

Entry points: group screen "…" menu (Report group, for non-admins of the group), event "…" menu
(Report event), announcement and file rows (Report).

## 6. Reporter feedback

When a report moves from open to actioned or dismissed, `app.notify('report_resolved', {kind, id})`.
`notify` re-reads it (resolved within the last 5 minutes) and tells the reporter by push, or email if
push can't reach them (honoring push and email preferences):

- actioned: "Thanks for your report. We reviewed it and took action."
- dismissed: "Thanks for your report. We reviewed it and didn't find a violation of our Community Guidelines."

It never says what action was taken or against whom.

## Threat notes (STRIDE)

- Spoofing: reports are inserted as `auth.uid()` (existing policy); `accept_terms` uses `auth.uid()`.
- Tampering: reporters can't change status (insert policy requires open; only admins update).
  `reported_user_id` is always derived server-side.
- Repudiation: `resolved_by` / `resolved_at` record who resolved each report.
- Information disclosure: no "this word" in errors; the blocklist isn't readable; target checks answer
  "not found" for groups you aren't in; feedback reveals no outcome details; alert emails go only to
  the moderation inbox.
- Denial of service: report rate limit (20/hour) and uniqueness bound alert emails; regex patterns are
  built from letters only, so no catastrophic backtracking.
- Elevation: new admin delete policies use `app.is_admin()`; group managers' existing rights unchanged.
