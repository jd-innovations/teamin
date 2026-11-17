# Messaging overhaul — design decisions

Scope: bring chat to the pickledeals feature set (see the comparison in the session of 2026-11-17).
Shipped in three stages; each stage is one migration plus client changes, tested before commit.

| Stage | Contents |
|---|---|
| 1 Chat core | Supabase Realtime replaces the socket relay; read receipts; instant send with retry; date separators; older history; typing bubble; header + options menu; no push for the chat on screen; send rate limit; message integrity fix |
| 2 Inbox + media | Mute / archive (swipe + menu); inbox filter chips; richer rows; photo messages; meet-up spot messages |
| 3 Marketplace | Conversations tied to a listing; listing strip; listing status lines; price offers (make, counter, accept, decline, withdraw). No payments. |

## Decisions

**Realtime transport — decided: Supabase Realtime Broadcast on private channels.** Rejected: keeping the
socket.io relay (an extra service to deploy and secure, and it trusted client-sent payloads). Topics:
`conversation:{id}` (messages, deletions, reactions, read markers, typing) and `user:{id}` (inbox
refresh). Database triggers call `realtime.send(..., private => true)` after the row is committed to the
table, so a broadcast never carries something the database rejected. Clients only broadcast `typing`.

**Channel authorization — decided: RLS on `realtime.messages`.** Receive: `conversation:{id}` only for
members (`app.is_conversation_member`), `user:{id}` only for that user. Send: broadcast extension only,
`conversation:{id}` topics only, members only. Topic ids are parsed with a safe uuid cast (garbage → no
access). Known limit: a member removed from a group keeps an already-joined channel until it reconnects.

**Message integrity — decided: senders may only delete.** A BEFORE UPDATE trigger allows exactly one
change for non-service callers: `deleted_at` from null to now. Today a sender can rewrite body and
`created_at` of their own message (verified 2026-11-17), which would let someone alter a reported
message. On insert the server sets `created_at` and clears `deleted_at`; clients can't backdate.

**Abuse limits.** Sending: 30 messages per sender per minute (SQLSTATE 54000), mirroring the report limit.
Listing conversations (stage 3): 20 new per user per day. Typing broadcasts are throttled client-side; a
member could spoof typing for another member of the same chat — cosmetic, accepted.

**Read receipts.** Reuse `conversation_members.last_read_at`; a receipt is "Read <time>" when the other
member's marker is at or after the message. Direct and listing chats only (groups show none). A member can
only move their own marker (existing UPDATE policy + SELECT check on the new row).

**Push while viewing.** `conversation_members.viewing_until` set by an RPC that only touches the caller's
own row (heartbeat every 30 s, expires after 45 s). `notify` skips recipients whose marker is in the future.

**Mute / archive (stage 2).** Per-member columns on `conversation_members`, own row only. A new message
clears `archived_at` for recipients. Muted members get no push.

**Message kinds (stage 2/3).** `kind` = text | image | spot | system | offer_event, with `meta jsonb`.
Clients may insert text, image and spot only; system and offer_event come from SECURITY DEFINER functions.
Insert trigger validates meta shape: image → `path` must be `{conversation_id}/{uuid}.jpg|png|webp`;
spot → name ≤ 200 chars, lat/lng in range.

**Chat photos (stage 2).** Private bucket `chat-images`, 8 MB limit, jpeg/png/webp allowlist, random uuid
filenames (never the client's name). Storage RLS: read and write only inside a conversation folder the
caller is a member of. Served through short-lived signed URLs, from Supabase's storage domain (a different
origin from the app). Re-encoding: iOS image picker re-encodes to JPEG; web re-encodes through a canvas,
which drops EXIF (location). No native image library is added (would force a new build).

**Listing conversations (stage 3).** Decided: a `direct` conversation with `listing_id` and `buyer_id` set
and `direct_key = 'listing:{listing_id}:{buyer_id}'`, one per (listing, buyer). Rejected: a new `listing`
conversation type, because widening the existing type check needs a `drop constraint`, and being
`direct` inherits the existing direct-chat block rules for free. Opened by an RPC that refuses the
seller, inactive listings, blocked pairs and banned accounts (20 new a day). A buyer can't read a sold
listing row, so `app.conversation_listing()` (members only) feeds the listing strip. Listing status
changes write a system line into each of its chats and expire pending offers.

**Offers (stage 3).** `offers` table, readable by the buyer and seller only, written only through RPCs:
make (buyer, one pending per conversation), counter (the party who must respond), accept / decline (the
party who must respond), withdraw (the offer's creator). Amount 1 cent to $1,000,000. Each transition
writes an `offer_event` message. Accepting changes nothing about money or the listing; payment stays out of
the app (PRD: no in-app purchases).

## Abuse twins

- Send messages → spam a group: 30/min limit, block, report.
- Subscribe to a chat → listen to someone else's: realtime RLS by membership.
- Send a photo → upload a storage bomb or someone else's folder: bucket size/type limits, folder RLS.
- Report a message → sender rewrites it first: update guard.
- Make an offer → forge "accepted" lines: offer_event only from RPCs; RPC checks whose turn it is.
- Viewing heartbeat → suppress someone else's pushes: RPC only writes the caller's own row.

## Known gaps (accepted for now)

- Members can still read a deleted message's original text by selecting the `messages` table directly
  (the views blank it). Admins need it for reports; a column-level fix is a follow-up.
- Orphaned chat photos (uploaded, never sent) are not cleaned up.
- `rafter run` (remote SAST/SCA) is pending the user's web-app run.
