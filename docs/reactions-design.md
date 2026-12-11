# Reactions

Long-press a chat message or photo, or a team announcement, to react. Approved mock: 2026-12-11.

## What people see

- **Long-press** opens `components/ReactionMenu`: the screen dims, a copy of the message sits where it was, the emoji bar
  (👍 ❤️ 😂 🙌 🔥 👀) is above it and the other actions (Copy, Report, Block, Delete, Remove) below. One tap reacts and
  closes. Your own reaction is outlined; tapping it again removes it. Same component on iOS and web (JS only).
- **Double-tap** a chat message or photo toggles ❤️. A single tap on a photo still opens it, after a short wait to rule
  out a second tap.
- **Chips** under a message or announcement show counts; tapping one adds or removes yours. On announcements a ☺︎+ chip
  opens the bar, and long-pressing a chip lists who reacted.
- No push or Activity rows for reactions.

## Data

- Chat: `message_reactions` (unchanged; emoji is free text up to 16 characters, the app only sends the six choices).
- Announcements: `announcement_reactions` (migration `20261211000003`), primary key (announcement, user, emoji).

## Security decisions

| Question | Decision |
| --- | --- |
| Who reads reactions? | Members of the announcement's team (`app.is_group_member` through the announcement). Leaving the team ends access. |
| Who writes? | Only yourself: `user_id` defaults to `app.current_user_id()`, the insert check requires it, and only `announcement_id, emoji` are insert-granted. Delete own rows only. No update. |
| Free text? | No. A check constraint limits `emoji` to the six choices, so the column can't carry words the text filter would have to catch. Adding a choice means changing the constraint. |
| Banned / suspended / terms? | `app.assert_not_banned()` BEFORE INSERT trigger, same as other user content. |
| Abuse volume? | Bounded by the primary key: at most six rows per person per announcement. No notifications, so toggling spams nobody. |
| What does it reveal? | Who reacted, by user id; names come from the team roster members already see. Blocks don't hide reactions, matching group chats (shared space). |
| Account deletion | Cascades from `profiles`; announcement deletion cascades too. No storage files. |
| Admin | Nothing admin-editable, so no `admin_activity` trigger. Reports stay on the announcement itself. |
