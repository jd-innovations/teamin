-- Reactions on team announcements (docs/reactions-design.md). Members of the team read them and add or remove their own.
-- The emoji is one of a fixed set, so the column can't carry free text. No notifications, no realtime.

create table public.announcement_reactions (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null default app.current_user_id() references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '🙌', '🔥', '👀')),
  created_at timestamptz not null default now(),
  primary key (announcement_id, user_id, emoji)
);
create index announcement_reactions_user_idx on public.announcement_reactions(user_id);

alter table public.announcement_reactions enable row level security;

create policy "members read announcement reactions"
  on public.announcement_reactions for select to authenticated
  using (exists (select 1 from public.announcements a where a.id = announcement_id and app.is_group_member(a.group_id)));

create policy "members react as themselves"
  on public.announcement_reactions for insert to authenticated
  with check (user_id = app.current_user_id()
    and exists (select 1 from public.announcements a where a.id = announcement_id and app.is_group_member(a.group_id)));

create policy "members remove their own reactions"
  on public.announcement_reactions for delete to authenticated
  using (user_id = app.current_user_id());

revoke all on public.announcement_reactions from anon, authenticated;
grant select, delete on public.announcement_reactions to authenticated;
grant insert (announcement_id, emoji) on public.announcement_reactions to authenticated;

-- Banned, suspended, or terms not accepted: no new reactions.
create trigger announcement_reactions_block_banned before insert on public.announcement_reactions
  for each row execute function app.assert_not_banned();
