# User directory — design decisions

Decided with the owner on 2026-11-17: opt-in adults only; approximate areas on the map; filters for
sport, skill, role and distance; message from a profile.

## Data

- **Separate table `directory_profiles`, not columns on `profiles`.** Profiles are readable by every
  signed-in user (display names across groups and chats); directory fields must only be visible when
  the person opted in. Rows are readable and writable by their owner only (RLS).
- **Opt-in, adults only.** `listed` defaults to false; a check constraint requires
  `adult_confirmed_at` to list. The 18+ confirmation is self-declared (the app collects no birth date)
  and the server stamps its time; it can't be backdated or moved.
- **Approximate location only.** A trigger rounds latitude/longitude to 2 decimals (~1 km) on every
  write, so an exact point is never stored. People type a neighborhood, city or ZIP; the map draws a
  1 km area with an initials bubble, never a pin. Distances are computed between rounded points.
- **Fields:** role (player / coach / organizer / parent), bio (300 chars), area name (100), up to 8
  sports from a fixed list, each with a skill level. A trigger rebuilds the sports list from the allowed
  values, so nothing else can be stored there.

## Access

- **One read path:** `search_directory()` (SECURITY DEFINER, signed-in only). It returns only listed
  adults, never banned accounts, never the caller, and never anyone with a block in either direction.
  Name search escapes `%` and `_`. At most 200 rows per call (map), 50 for the list.
- **Profile screen** uses the row from the latest search (no by-id lookup endpoint), so there is no way
  to fetch an unlisted person's entry by guessing an id.
- **Messaging** reuses `get_or_create_direct_conversation`, which now caps new direct chats at 20 a day
  per person (`conversations.created_by`); existing chats always reopen. Block and report are on the
  profile screen.

## Moderation

- Admins can hide a person from search without banning them (`directory_moderation`, written only by
  `admin_set_directory_hidden()`). It lives outside `directory_profiles`, so the owner can't clear it by
  editing, unlisting or recreating their entry. The owner sees that they were hidden and the reason;
  reasons are written for them and never quote a report.
- The admin view shows entries without coordinates; admins don't need anyone's area on a map.

## Abuse twins

- Browse the directory → scrape everyone's area: only opted-in adults, ~1 km areas, signed-in only.
- Find a child: listing needs the 18+ confirmation; youth-team members are not listed unless an adult
  account opts in.
- Message strangers in bulk: 20 new direct chats a day, plus the 30-messages-a-minute limit, block and report.
- Stalk someone who blocked you: blocks hide both ways in search.
- Locate someone precisely by trilateration on distances: distances are between ~1 km-rounded points,
  so the best an attacker can recover is the rounded area that is already shown.

## Known gaps

- Age is self-declared. Real verification would need an identity provider.
- Map view on web needs a multi-point web map (MapKit JS key or a bundled map library); web shows
  the list instead.
