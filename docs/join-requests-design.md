# Custom join codes and "Approve new members"

Batch F of `docs/flow-improvements-plan.md`. Mock-up: "Batch F" page of the canvas. Extends `docs/invite-design.md`.

## What it does

- **Custom code.** A team admin can replace the random join code with one they choose ("HAWKS12"). Links, QR codes
  and the old code stop working, as with New code.
- **Approve new members** (per team, off by default). With it on, a code or link creates a join request instead of
  a membership. Admins approve or decline from the team screen. Admins get a push for each request; the person gets
  one when approved.

## Flow

```
[App, admin] --set_join_code(group, code)--> [Postgres]  admin of that team, not banned, rules, 10 tries an hour
[App, admin] --set_group_approval(group, on)--> [Postgres]  admin of that team
[App, anyone signed in] --join_group_with_code(code)--> [Postgres]
      wrong code: records a failed attempt (10 an hour, shared with the old RPC), returns status not_found
      team approves members: inserts join_requests (pending), notify('join_request'), returns requested + team name
      otherwise: inserts group_members, returns joined
[App, admin] --decide_join_request(id, approve)--> [Postgres]  admin of the request's team
      approve: inserts group_members, notify('join_approved'); decline: notify('join_declined') (Activity only)
[App, requester] --cancel_join_request(id) / my_join_requests()--> own requests only
```

## Decisions

| Question | Decided | Why / rejected |
| --- | --- | --- |
| Who changes codes and the setting | Admins of that team only (`app.is_group_admin`), checked inside SECURITY DEFINER RPCs | Same rule as New code. Co-managers run the schedule, not membership. |
| Direct table writes | Revoke table-wide UPDATE/INSERT on `groups` from `authenticated`. Grant UPDATE only on name, sport, description, cover_image_url, location_name, latitude, longitude; INSERT only on those plus created_by | Today `authenticated` holds UPDATE on every column (id, created_by, created_at, join_code). RLS limits it to the team's admins, but join_code must now go only through `set_join_code`, and the other columns were never meant to be writable. Closes the known gap in invite-design.md. |
| Code rules | 6–12 letters and digits after removing spaces and dashes, case-insensitive, at least one digit for custom codes, not on the reserved list, and not containing a word from `app.moderation_terms` | The digit rule keeps out plain team names (the user agreed). Random codes keep their 6-character alphabet. |
| Look-alikes | A stored key column `join_code_key = translate(join_code, '01L', 'OII')` with a unique index. Joining compares keys | A typed 0 for O still works, and two teams can't hold codes that look the same. Random codes never contain 0, 1, I or O, so existing codes keep distinct keys. |
| "That code is taken" | Returned as a status, never with the other team's name or id. Every try is recorded in `join_code_attempts`. 10 tries an hour per admin, then 54000 | Stops an admin from using the field to probe which codes exist. The real guessing defense is still the 10-wrong-codes-an-hour limit on joining. |
| Guessable codes | Accepted with a warning ("Anyone with this code can join") and the approve switch beside it | Admins choose the trade-off; approval is the fix. |
| Join requests | `join_requests(id, group_id, user_id, status, created_at, decided_by, decided_at)`. One pending per person per team (partial unique index). Pending requests older than 30 days count as expired (filtered in reads and refused in `decide`). 20 new requests a day per person | Expiry by query needs no cron job. The daily cap stops one account spamming admins. |
| Who reads requests | The requester (own rows) and the team's admins (RLS). No client writes; every change goes through an RPC | Members don't see who is waiting, like the No answer yet list. |
| What the requester learns | `my_join_requests()` returns their pending requests with the team name only | They already had the code. Nothing else about the team leaks before they're in. |
| Old app builds | `join_group_by_code` keeps its signature. For a team that approves members it records the request and returns no rows, so an old build shows "no group matches" | It must not let anyone skip approval. All TestFlight phones get the new screens over the air. |
| Bans | `app.assert_not_banned()` trigger on `join_requests` insert. The team's admin deciding is checked the same way inside `decide_join_request` | Same place every posting path is stopped. |
| Deletion | `join_requests` and `join_code_attempts` cascade from profiles and groups | Account deletion and team deletion clean them up. |
| Notices | `join_request` to the team's admins (Team category, push then email fallback, Activity). `join_approved` to the person (same). `join_declined`: Activity only | No push on decline, as in the mock-up. Notify re-reads the request and skips it if no longer pending (approve) or stale. |
| Grants | EXECUTE on every new RPC to `authenticated` only; PUBLIC and anon revoked | CLAUDE.md rule. |

## STRIDE

- **Spoofing**: identity is `auth.uid()`. Nothing new.
- **Tampering**: clients can't write `groups.join_code`, `join_requests` or the attempt tables. The approver's role is
  checked against the request's team inside the RPC, not taken from the client.
- **Repudiation**: requests record `decided_by` and `decided_at`. Code changes record the admin in `join_code_attempts`.
- **Information disclosure**: "taken" never names the team. The requester sees only the team name. Members don't see
  requests. Admins see the requester's display name and photo (already visible to anyone who shares a team).
- **Denial of service**: 10 wrong codes an hour per user for joining, 10 code tries an hour per admin, 20 requests a day
  per person, one pending per team.
- **Elevation of privilege**: approving needs team admin. Co-managers and members can't approve, change the code or
  flip the setting. Site staff keep their existing policies.

Abuse twins: "An admin picks HAWKS and strangers join" → warning plus the approve switch, and the existing join rate
limit. "Someone floods a team with requests" → one pending per team, 20 a day per account, and admins can block.

Residual risk accepted: a simple custom code on a team without approval can be guessed by someone determined, within
the 10-an-hour limit. The app says so where the code is chosen.
