# Admin dashboard phase 1: roles, two-step sign-in, activity log, shell

Written 2026-11-27. Plan: `docs/admin-dashboard-plan.md`. Security walk: rafter-secure-design (auth).

## Roles

| Decision | Choice | Why |
| --- | --- | --- |
| Model | RBAC with two site roles on `profiles.role`: `admin`, `moderator` (plus `member`) | Small team; a role column is enough. More roles later are enum values. |
| Checks | `app.is_admin()` (admin) and `app.is_staff()` (admin or moderator). Both require not banned and, once switched on, a two-step session (`aal2`). | One place decides; every policy and SECURITY DEFINER function calls one of them. |
| Moderator can | read and resolve reports; remove messages, listings, events, announcements, group file rows and members; hide from the directory; ban and unban; read groups, rosters, profiles, details, offers, terms acceptances | The safety job. |
| Admin only | change roles and names, delete accounts, delete or edit groups, promo codes, wallet, settings, activity log, storage file removal (storage policies can't be altered from migrations here) | Irreversible or governance actions. |
| Where enforced | Database: policies via `alter policy`, functions, views, `app.profile_guard` (moderators may change only ban fields of other people). The UI hides what a role can't do, but the database refuses it anyway. | |

## Two-step sign-in (TOTP)

| Decision | Choice | Why |
| --- | --- | --- |
| Primitive | Supabase Auth MFA, TOTP factor (authenticator app). Verified sessions carry `aal: aal2` in the JWT. | Maintained by Supabase; no homegrown codes. |
| Dashboard flow | Staff without a factor enroll (QR code + 6-digit check); with a factor, enter a code each session. The dashboard also locks after 30 minutes idle and asks for a code again (client-side). | |
| Database enforcement | `app.settings` key `admin_mfa_required`. When true, `is_admin()` / `is_staff()` are false without `aal2`, so every admin policy and function refuses aal1 sessions. Starts false; switched on after the owner enrolls. Only an admin can change it, and once it's on, changing it needs `aal2`, so a stolen aal1 session can't switch it off. | Turning it on before anyone enrolled would lock the owner out. |
| Enrollment bypass | Supabase requires aal2 to add a second factor or remove one once a factor exists. Before the first factor any session can enroll, so staff should enroll right away. | Documented risk. |
| Lost phone | Remove the factor in Supabase Dashboard → Authentication → Users → the user → MFA factors, then enroll again. | |
| Edge function | `delete-account` (admin path) checks the JWT `aal` claim when the setting is on. | |

## Activity log

| Decision | Choice | Why |
| --- | --- | --- |
| Store | `public.admin_activity` (actor, actor role, action, table, record id, before, after, time). | |
| Writes | AFTER triggers (`app.log_staff_change`) on moderated tables, only when the actor is staff and the row isn't their own (own listing, own message) or a group they manage. The delete-account function writes its own entry when an admin deletes someone else. | The database writes it, so no admin path can skip it. |
| Append-only | No insert/update/delete policies for clients; a BEFORE UPDATE OR DELETE trigger refuses changes for everyone. | Repudiation. |
| Readers | Admins only (`is_admin()`). | Contains before/after content. |

## Search and tables

- `admin_search(p_query)`: staff only, 2–100 characters, `%`/`_` escaped, up to 8 results per kind (people,
  groups, listings, reports). Emails are matched and shown to admins only.
- Data table: client-side sort/filter/CSV export; CSV cells starting with `= + - @` tab or CR get a leading
  apostrophe (formula injection).

## Threat notes

- Spoofing: staff identity is the Supabase JWT; role comes from `profiles`, never from the client.
- Tampering: role and ban changes go through `profile_guard`; moderators can't promote themselves.
- Repudiation: activity log, append-only.
- Information disclosure: emails to admins only; log to admins only; search answers nothing to non-staff.
- Elevation: aal2 requirement in the database once on; setting change itself requires admin + aal2.
