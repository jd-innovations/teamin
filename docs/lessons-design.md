# Lessons in the marketplace: design and security decisions

Decided and built 2026-11-30. Coaches offer lessons as marketplace listings next to gear. No payments: people agree on
times and payment in the listing chat, as with gear.

## Decisions

- Any adult member can post lessons (not only directory coaches). Posting requires an "I'm 18 or older" confirmation,
  stored on the listing (`adult_confirmed`, required by the database for lessons).
- Online lessons are allowed (in person, online, or both). Online-only lessons store no place and no map pin.
- No offers on lessons: hidden in the chat and refused by `make_offer` (`offers_not_available`).
- No reviews or ratings for now (fake and retaliatory reviews need their own moderation).

## Data

- Same `listings` table with `kind` (`gear` | `lesson`, insert-only column grant; `app.listing_before_edit` refuses a
  change, staff included, so a gear listing can't skip the 18+ step by becoming a lesson).
- Lesson columns: `lesson_format` (private, small_group, clinic), `lesson_minutes` (30/45/60/90/120), `price_unit`
  (hour, session, package, free), `lesson_sessions` (2–50, package only), `lesson_levels` (beginner/intermediate/
  advanced, 1–3), `lesson_mode`, `availability_text` (≤200, word-filtered by `listings_zz_moderate_lesson`).
  Check constraint `listings_kind_fields` keeps gear and lesson fields apart (condition is gear-only now nullable).
- The sport is the listing category (the "Other equipment" category reads "Other sport" for lessons).
- `listing_cards` appends the lesson columns; `app.conversation_listing` adds `kind`, `price_unit`, `lesson_sessions`.
- Status: lessons pause instead of selling. Pause reuses `pending` (still in browse, "Paused" / "Not taking new
  students"); `set_listing_status('sold')` is refused for lessons. Expiry and renewal are the same as gear (30 days).
- Chat status lines are worded for lessons ("The coach isn't taking new students right now").

## Safety

- Full safety tips above "Message coach" and a one-line version under the listing strip in lesson chats (buyer side):
  public places, a parent at lessons for anyone under 18, no paying ahead, report concerns.
- Report category `child_safety` ("Safety concern involving a minor") on every report form. In `admin_safety_queue`
  those reports are due in 2 hours (others 24) and sort first; the dashboard marks them URGENT; the moderation email
  subject starts with URGENT (notify `report_filed`).
- No "verified" or "background checked" badges: TeamIn can't verify them. The listing, form and Terms say TeamIn
  doesn't vet coaches or handle payment.
- Everything else is inherited: word filter, blocks, reports, bans and suspensions (`assert_not_banned`), approximate
  (~1 km) locations, the listing image bucket rules.

## Terms

- Terms version 2 adds a Community Guidelines section "Lessons and coaching" and two paragraphs under "Marketplace".
- Rollout without lockout: `accept_terms` accepts the current version or the next one, the app update asks for
  version 2, then migration `20261002000003_terms_v2.sql` makes 2 current (apply right after publishing the update).

## Threat check (STRIDE)

- Spoofing: a minor or a bad actor posing as a coach. Mitigations: 18+ confirmation (attestation, not verification,
  stated plainly), Terms, reports reviewed first, bans. Real identity verification is out of scope.
- Tampering: kind and the 18+ flag can't be changed after posting; lesson fields validated in the database.
- Repudiation: listings, chats and reports are kept with evidence snapshots; staff actions are logged.
- Information disclosure: lesson places are a venue or area text plus a ~1 km approximate pin, never a home address
  (form hint), and online-only lessons store none.
- Denial of service: the same listing limits as gear (renewals, expiry); no new public endpoints.
- Elevation: no new roles or RPCs callable beyond existing listing grants.
