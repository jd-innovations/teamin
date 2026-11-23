-- Team tools, features 4 and 9: announcements, push for new events, and the email preference.

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index announcements_group_idx on public.announcements(group_id, created_at desc);
create index announcements_author_idx on public.announcements(author_id);

alter table public.announcements enable row level security;

create policy "members read announcements"
  on public.announcements for select to authenticated
  using (app.is_group_member(group_id));

create policy "managers post announcements"
  on public.announcements for insert to authenticated
  with check (app.can_manage_group(group_id) and author_id = app.current_user_id());

create policy "managers delete announcements"
  on public.announcements for delete to authenticated
  using (app.can_manage_group(group_id));

revoke all on public.announcements from anon, authenticated;
grant select, delete on public.announcements to authenticated;
grant insert (group_id, author_id, body) on public.announcements to authenticated;

-- Trims the text, stamps server time, blocks banned accounts, and caps 10 a day per group.
create or replace function app.announcement_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.profiles where id = app.current_user_id() and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if (select count(*) from public.announcements
      where group_id = new.group_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'announcement_limit' using errcode = '54000';
  end if;
  new.body := btrim(new.body);
  new.created_at := now();
  return new;
end;
$$;

create trigger announcements_guard before insert on public.announcements
  for each row execute function app.announcement_guard();

create or replace function app.on_announcement_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app.notify('announcement', jsonb_build_object('id', new.id));
  return new;
end;
$$;

create trigger announcements_notify after insert on public.announcements
  for each row execute function app.on_announcement_insert();

-- New events: one notification per event, or per series (only its first occurrence, which
-- create_event_series inserts first, in its own statement).
create or replace function app.on_event_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.series_id is null
     or not exists (select 1 from public.events where series_id = new.series_id and id <> new.id) then
    perform app.notify('event_created', jsonb_build_object('id', new.id));
  end if;
  return new;
end;
$$;

create trigger events_notify after insert on public.events
  for each row execute function app.on_event_insert();

-- Email updates (feature 9): on by default; only used for people push can't reach.
alter table public.user_settings add column email_enabled boolean not null default true;
