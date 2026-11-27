# Leaving groups, removing members, making admins

Group screen (`app/groups/[id].tsx`), the same on web and iOS:

- **Every member** sees a "Leave group" button at the bottom. If they're the group's last member
  and an admin, the button reads "Delete group" instead.
- **Admins** tap a non-admin in the roster to get:
  - View profile
  - Make or Remove co-manager
  - Make admin (asks to confirm)
  - Remove from group (asks to confirm)

## Server rules

Clients have no direct UPDATE or DELETE on `group_members`
(`20260927000002_group_members_lockdown.sql`). Every change goes through a SECURITY DEFINER
function that only `authenticated` can execute
(`20260927000001_group_membership.sql`):

| Function | Who | Refuses |
| --- | --- | --- |
| `leave_group(group)` | any member | the last admin while others remain (P0011, `last_admin`); the last member (P0012, `last_member`, the app offers Delete group) |
| `remove_group_member(group, user)` | group admins | removing yourself (use leave), removing an admin |
| `set_group_member_role(group, user, role)` | group admins | changing an admin's role |

Each function locks the group row (`for update`) before checking. That way two admins leaving
at the same moment can't leave the group with no admin.

Deleting a group still goes through the existing "admins can delete their groups" RLS policy.
`group_members`, the chat, events, announcements and the file rows all cascade with it.
The files themselves stay in the `group-files` storage bucket, the same orphaned-files tradeoff
as covers and avatars.

## Why the lockdown

The old policies let a group admin update any column of a roster row. They could:

- set `user_id` to anyone, adding a person to their group without consent
- move a row to another group they administer
- demote the other admins
- delete their own admin row and leave the group with no admin

Admins also can't demote or remove other admins now. That rules out admin-versus-admin
takeovers; a dispute goes to the app's moderators, who can remove members through the admin
dashboard policies.

Leaving or being removed takes the person out of the group chat through the existing
`group_members_sync_conversation` trigger.
