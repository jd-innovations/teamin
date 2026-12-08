# Group invites

Every member can invite people to a group. The group screen has a QR button on the cover and an
"Invite people" button in the Join code card. Both open `components/InviteSheet.tsx`, which has:

- a QR code
- Share via Messages (iOS)
- Share link (the iOS share sheet, or the browser's share option on web, falling back to copying the link)
- the code with a Copy button
- for group admins, New code

## Link

`https://jointeamin.com/groups/join?code=XXXXXX` (`lib/invite.ts`). The link always uses the public
domain, so it works whatever device or browser opens it:

- **TeamIn installed:** it opens the app as a Universal Link. The AASA file already covers `/groups/*`.
- **Otherwise:** it opens the web app.

The join screen fills in the code, and joining still takes a tap. A link never joins anyone on its
own, so a link in a message can't add someone to a group without them knowing.

**Opened while signed out:** the root layout reads the URL (`expo-linking` `useURL`) and validates
the code with `parseInviteCode`. It keeps only the code, never the URL, in `lib/storage` under
`pending_invite_code`, so there is no open redirect. After sign-in it opens `/groups/join?code=…`
once. Storage survives the web OAuth reload.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Who can invite | Every member | Asked for by the product owner. Members could already read `groups.join_code` under RLS, so nothing new is exposed. |
| Brute force | `join_group_by_code` records wrong codes in `group_join_attempts` and refuses after 10 in an hour (SQLSTATE 54000) | Wider sharing makes codes a bigger target. There are 32^6 ≈ 1.07e9 codes. |
| Recording attempts | A wrong code returns no rows instead of raising P0002 | Raising would roll back the attempt row. The client already treats no rows as not found. |
| Attempt table access | RLS on with no policies, and anon/authenticated privileges revoked | Only the SECURITY DEFINER function writes to it. Rows cascade with `auth.users`. |
| Revoking links | `regenerate_join_code(group)`, group admins only (`app.is_group_admin`), SECURITY DEFINER, EXECUTE for `authenticated` only | A QR code that has been printed or forwarded can't be taken back any other way. Existing members stay in the group. |
| QR library | `qrcode-generator@2.0.4`, pinned exactly | MIT licence, no dependencies, no install scripts, maintained by its original author. It's pure JS and renders with Views (`components/QrCode.tsx`), so it needs no native module or new build. |
| QR colors | `color.qr` token, dark on light in both themes | Cameras need contrast and a light quiet zone. |

## Later: private groups

A private group will turn a code or link join into a request that an admin approves. The link and
sheet stay as they are; only `join_group_by_code` changes. In a private group it records a
request instead of a membership.

## Known gap (closed 2026-12-08)

Group admins could `update groups.join_code` directly. Migration 20261208000001 limits client writes to the
descriptive columns; codes change only through `regenerate_join_code` and `set_join_code`
(docs/join-requests-design.md). Private groups ("Later" above) are now the "Approve new members" setting.
