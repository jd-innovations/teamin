# Member profiles

Every member has a profile page at `/profile/[id]`. It shows their photo, name, city, about text,
sports, the month they joined, the groups you share, and their active listings. On your own profile
you get an Edit button, which opens `/profile/edit`. On anyone else's you get Message, plus Report
and Block in the header menu.

## Data

| Field | Where | Who can read it |
| --- | --- | --- |
| Name, photo, joined date | `profiles` | Any signed-in member (unchanged; names already appear next to messages, rosters and listings) |
| About, city, sports | `profile_details` | The owner and admins directly; everyone else only through `get_profile()` |
| Groups in common | Worked out by `get_profile()` | Only groups both people belong to, so nothing the viewer couldn't already see on those rosters |
| Active listings | `listing_cards` | Unchanged: listings are public |

`profile_details` is a separate table, like `directory_profiles`, so that the rules about who can
read it live in one function instead of in every query that touches `profiles`.

## Blocks and bans (`get_profile`)

| Situation | What the viewer sees |
| --- | --- |
| No block | Everything |
| You blocked them | Name and photo, "You blocked …", Unblock |
| They blocked you, or they are banned | Name and photo, "This profile isn't available" (it doesn't say which) |
| You, or an admin | Everything |

Signed-out callers are refused.

## Writes

- Members can write only their name and photo on `profiles`, and only about, city and sports on
  `profile_details`. Everything else goes through grants and `app.profile_guard()`.
- `role`, `banned_at` and `banned_reason` can be changed only by admins (bans from the dashboard) or
  from SQL. Before 2026-11-17 any member could make themselves an admin or lift their own ban;
  migration `20260917000015` closed that.
- A profile photo must be a URL in the member's own folder of this project's `avatars` bucket
  (images only, 2 MB). That means a photo can't point at another server, where it could log the IP
  address of everyone who views it.
- A name can't contain Admin, Administrator, Moderator or Team Joined.
- About is at most 300 characters and city at most 60. Sports come from the directory list, up to 8.
  Text is trimmed on the server, and the app displays it as plain text.
- Banned members can't edit their details (`app.assert_not_banned`).
- Ban reasons are visible only to admins, through `admin_users` / `app.admin_ban_reason()`.
- Group cover URLs must be a single file in the group's own `group-covers/<group id>/` folder of this
  project (`groups_cover_image_url_strict`), the same kind of rule as profile photos.

## Not done (later)

- There is no rate limit on profile edits. Renaming over and over is visible to group members, but
  harmless so far.
