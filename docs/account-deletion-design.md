# Account deletion

Written 2026-11-27. App Review guideline 5.1.1(v): deleting an account must delete its data. The old
`delete_my_account()` removed the `auth.users` row only. `profiles` has no foreign key to `auth.users`,
so nothing cascaded: the profile, details, directory entry, memberships, photos, and the (soft-deleted)
messages and (removed) listings all stayed.

## Flow

```
app (Me > Delete account)  --JWT-->  delete-account edge function (service role)
  1. who: auth.getUser(jwt). Self, or a target user_id when the caller is a site admin.
  2. files: account_file_paths(target) + folder listings of avatars/<uid>/ and listing-images/<uid>/
  3. remove those files through the Storage API   (SQL can't: storage.protect_delete)
  4. erase_account_service(target)  ->  app.erase_account(target)   (one transaction)
```

Files go first. If removing them fails, nothing in the database has changed and the person can try
again. If the database step fails afterwards, the only effect is missing images, and a retry still works
(files are found by folder as well as by row).

## What app.erase_account deletes or hands over

| Data | Action | Why |
| --- | --- | --- |
| Groups where they're the last member | Deleted (events, chat, files, announcements cascade) | Nobody left to use them. |
| Groups with other members where they're the only admin | The next member becomes admin (co-managers first, then longest-standing) | The group keeps working; same rule as leave_group. |
| `groups.created_by`, `events.created_by` (not null) | Reassigned to an admin of the group | Team schedules survive; the person's id doesn't. |
| Their messages (all chats) | Deleted (reactions and reports on them cascade) | Their words are their data. |
| Their listings | Deleted (images, favorites, offers cascade; chats keep the thread without the listing) | |
| Reports they filed | Deleted | No identity kept. |
| `resolved_by`, `promo_codes.created_by` (admins) | Set to null | |
| Profile | Deleted, cascading memberships, RSVPs, attendance, blocks, reports about them, offers, directory entry and moderation, profile details, settings, push tokens, terms acceptance, calendar feed, wallet redemptions, favorites | |
| `auth.users` row | Deleted | Sign-in is gone; signing up again starts a fresh account. |

Files removed: avatar folder, listing photo folder, chat photos they sent, group files they uploaded,
and covers of groups deleted with them.

## Access control

- `app.erase_account(uuid)` lives in the `app` schema (not exposed by the API).
- `public.erase_account_service(uuid)` and `public.account_file_paths(uuid)` refuse any caller whose
  JWT role isn't `service_role` (checked inside, so a missing revoke can't open them), and EXECUTE is
  revoked from anon and authenticated.
- The edge function decides the target: the caller's own id, or another id only after confirming the
  caller's `profiles.role` is admin. The target id must be a UUID.
- `delete_my_account()` stays for older app builds: it runs the database step for `auth.uid()` (files
  from those builds are left in storage until the person deletes again from a current build, which they
  can't; acceptable for the one pre-update phone).

## Not covered

- Supabase backups keep deleted rows until they age out (provider retention).
- Hosting logs (Supabase, Vercel) keep IP addresses for their retention periods.
- Ban evasion by signing up again with the same email isn't blocked.
