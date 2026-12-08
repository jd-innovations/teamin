# Invite preview and one-tap join (flow plan Batch D)

An invite link opened before sign-in shows which team it's for on the sign-in screen. After sign-in the join screen
shows the same preview with one button ("Join Riverside Hawks U12", or "Ask to join" for teams that approve members),
then "You're in!" with See the schedule / Go to the team. Typed codes keep the plain join screen.

## How it works

- `invite-preview` edge function, deployed with verify_jwt off. `POST {"code"}` →
  `{"status":"found","name","sport","coverUrl","approveMembers"}`, `{"status":"not_found"}`, or 429 `rate_limited`.
- It cleans the code like `parseInviteCode` (letters and digits, 6–12) and calls `invite_preview_service(code,
  visitor)` with the service role. That RPC is EXECUTE-granted to `service_role` only.
- Limits in SQL, counted on every lookup (found or not): 30 an hour per visitor, 3000 an hour in total
  (`invite_preview_hits`, RLS on, no client grants, pruned daily by the `invite-preview-prune` cron job).
- Visitor key: HMAC-SHA256 of the client IP, keyed with the notify secret, truncated to 128 bits. The IP comes from
  `cf-connecting-ip` (set by Cloudflare in front of Supabase, not by the caller), else the last `X-Forwarded-For` hop.
  The IP itself is never stored.
- The cover URL is passed on only if it's this project's public `group-covers` file, rewritten to a 640×360 render.
- Client: `lib/invitePreview.ts` (`fetchInvitePreview`, `useInvitePreview`, `usePendingInviteCode`),
  `components/InvitePreviewCard`. The root layout still keeps only the validated code (`pending_invite_code`) and
  opens `/groups/join?code=…` after sign-in; `lib/invite.ts` now notifies listeners so the sign-in screen updates.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| What the preview reveals | Name, sport, cover photo, whether an admin approves members | Enough to recognize the team. No members, location, schedule or code. |
| Unknown code | `not_found`, same shape and status as a malformed code | No difference between "bad shape" and "no such team". |
| Guessing | Per-visitor and global hourly caps on all lookups | Random codes are 32^6; custom codes can be guessable words, so the caps matter. A guessed code reveals only the four fields above, and joining is still limited to 10 wrong codes an hour per account. Teams worried about this can turn on Approve new members. |
| Spoofed IPs | `cf-connecting-ip` first | Rotating a client-supplied header can't escape the global cap either. |
| One-tap join | The join screen's single button after sign-in | A link never joins by itself (docs/invite-design.md); it still takes a tap on a screen that names the team. |
| CORS | `*`, POST only, no cookies or credentials | The response is public by design. |

## STRIDE

- **Spoofing:** nothing is authenticated; the function only reads public-by-design fields.
- **Tampering:** read-only apart from the hit log, written by the service-role RPC.
- **Repudiation:** not applicable (no user action).
- **Information disclosure:** limited to the four fields; no team ids. The hit log holds HMACs, not IPs.
- **Denial of service:** the global cap bounds database work at 3000 lookups an hour; past it, everyone gets 429
  until the hour rolls over (the app falls back to the plain join screen).
- **Elevation of privilege:** the RPC can't be called by anon or authenticated; joining still goes through
  `join_group_with_code` with its own checks.
