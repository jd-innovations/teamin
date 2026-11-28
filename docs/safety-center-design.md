# Admin dashboard phase 2: safety center

Written 2026-11-28. Plan: `docs/admin-dashboard-plan.md`. Builds on `docs/moderation-design.md` and
`docs/admin-foundation-design.md`. Security walk: rafter-secure-design (API, data, ingestion, threats).

## Queue

| Decision | Choice | Why |
| --- | --- | --- |
| One queue | View `admin_safety_queue` (security_invoker, `is_staff()`) unioning message and content reports into one shape: kind, id, target, category, details, status, reported time, due time (reported + 24 h), assignee, reporter, reported person, and history counts. | One list to work through, oldest due first. |
| History | Per row: reports the reported person has received (and how many were actioned), reports the reporter has filed (and how many were dismissed), current ban or suspension. | Repeat offenders and unreliable reporters stand out. |
| Assignment | `assigned_to`, `assigned_at` on both report tables, set by staff (existing staff update policies). | Two moderators don't work the same report. |

## Evidence

| Decision | Choice | Why |
| --- | --- | --- |
| What | A JSON snapshot of the reported thing at report time: message (text, kind, photo path, sender name, time), listing (title, description, price, condition, photo paths), group (name, description), event (title, notes, place), announcement (text), file (name, type, path), member (name, photo). | Content can be deleted or edited after the report. |
| Where | `report_evidence` (report kind + id, data), RLS: staff read only, no client writes. Written by AFTER INSERT triggers on the report tables. | Reporters can read their own report rows; a separate table keeps the snapshot (which may include things the reporter shouldn't see later) staff-only. |
| Minimisation | For member reports only the public name and photo, never private profile details. | The snapshot holds no more than the reporter could see. |
| Retention | Cascades with the report: deleted when the report is (including when either account is deleted). | Matches the Privacy Policy. |

## Suspensions and bans

| Decision | Choice | Why |
| --- | --- | --- |
| Columns | `profiles.suspended_until`, `suspended_at`, `sanction_message`. `banned_at` stays the ban. `banned_reason` stays staff-internal. | |
| Effect | `app.assert_not_banned()` (on every content insert) also refuses while `suspended_until > now()` (`account_suspended`, 42501). Suspensions expire by themselves. | Same enforcement point as bans. |
| Who | Staff set them. `profile_guard` lets moderators change only ban and suspension fields, only on members. Members can't touch them (column grants plus the guard). | |
| Message to the person | `sanction_message` is what the person sees. The dashboard's suspend and ban actions offer fixed reasons tied to the category and never quote the reporter. | Reporter privacy. |
| Person's view | `my_sanction()` RPC returns only the caller's own ban or suspension, message and appeal status. The Me tab shows a card with Appeal. | Members can't read other people's sanctions. |
| Notice | Setting a ban or suspension sends the person a push or email (`sanction` event). | They learn about it and can appeal. |

## Appeals

| Decision | Choice | Why |
| --- | --- | --- |
| Store | `moderation_appeals` (user, sanction kind, sanction start, message 10–1000 characters, status open / upheld / overturned, staff response, resolver, times). RLS: own rows readable, staff read all, no client writes. | |
| Submit | `submit_appeal(p_message)`, SECURITY DEFINER: caller must currently be banned or suspended. One appeal per sanction (unique on user + sanction start). | Banned people can't insert normally, so it must be a definer RPC, and only for the caller. |
| Decide | `resolve_appeal(p_id, p_decision, p_response)`, staff only. Overturn clears the ban or suspension. Response 0–1000 characters, shown to the person. | |
| Notifications | `appeal_filed` emails the moderation inbox. `appeal_resolved` tells the person (push or email). | |

## Word filter

Staff RPCs over `app.moderation_terms` (which gains `active`): `admin_list_terms()`, `admin_upsert_term(term,
severity)` (same letters-only check as the table), `admin_set_term_active(term, active)` (no deletes; history kept),
`admin_test_text(text)` (returns the severity, never which word). The filter reads active terms only. Changes are
logged in the activity log.

Not built: counting blocked posts. A blocked post raises an error, which rolls back anything recorded in the same
transaction; counting it needs logging outside the database. Deferred.

## Threat notes

- BOLA: `my_sanction` and `submit_appeal` only ever use `auth.uid()`; staff RPCs check `is_staff()` (aal2 once
  required).
- Tampering: evidence is written by triggers and has no client write path; reports' status, assignee and evidence
  can't be set by reporters.
- Input: appeal and response lengths bounded; terms letters only (no regex injection, no slow patterns).
- Information disclosure: evidence and history staff-only; sanction messages never quote reports; filter test
  returns only a severity.
- Denial of service: one appeal per sanction; report rate limit unchanged.
