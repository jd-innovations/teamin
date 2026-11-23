-- Team tools, features 5 and 6: private calendar subscription links and group files.

-- Calendar feeds ------------------------------------------------------------------------------
-- One link per person. Only the SHA-256 of the token is stored; the raw token is returned once
-- by reset_calendar_feed(). The public `calendar` edge function resolves a token to a user
-- through calendar_feed_user(), which only the service role may call.
create table public.calendar_feeds (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now()
);
alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from anon, authenticated;
-- No policies: clients never read this table.

create or replace function public.reset_calendar_feed()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me uuid := app.current_user_id();
  v_token text;
begin
  if v_me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  v_token := translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
  insert into public.calendar_feeds (user_id, token_hash, created_at)
  values (v_me, extensions.digest(v_token, 'sha256'), now())
  on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = excluded.created_at;
  return v_token;
end;
$$;

create or replace function public.remove_calendar_feed()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.calendar_feeds where user_id = app.current_user_id();
$$;

create or replace function public.has_calendar_feed()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.calendar_feeds where user_id = app.current_user_id());
$$;

create or replace function public.calendar_feed_user(p_token text)
returns uuid
language sql
stable
security definer
set search_path = public, extensions
as $$
  select f.user_id
  from public.calendar_feeds f
  join public.profiles p on p.id = f.user_id
  where p_token ~ '^[A-Za-z0-9_-]{43}$'
    and f.token_hash = extensions.digest(p_token, 'sha256')
    and p.banned_at is null;
$$;

revoke execute on function public.reset_calendar_feed() from public, anon;
revoke execute on function public.remove_calendar_feed() from public, anon;
revoke execute on function public.has_calendar_feed() from public, anon;
revoke execute on function public.calendar_feed_user(text) from public, anon, authenticated;
grant execute on function public.reset_calendar_feed() to authenticated;
grant execute on function public.remove_calendar_feed() to authenticated;
grant execute on function public.has_calendar_feed() to authenticated;
grant execute on function public.calendar_feed_user(text) to service_role;

-- Group files ---------------------------------------------------------------------------------
-- Private bucket, <group_id>/<random uuid>.<ext>. Managers upload and delete; members read
-- through short-lived signed URLs. The client's file name is display text only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-files', 'group-files', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "group members read group files"
  on storage.objects for select to authenticated
  using (bucket_id = 'group-files' and app.is_group_member(((storage.foldername(name))[1])::uuid));

create policy "group managers upload group files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'group-files'
    and app.can_manage_group(((storage.foldername(name))[1])::uuid)
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$'
  );

create policy "group managers delete group files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'group-files' and app.can_manage_group(((storage.foldername(name))[1])::uuid));
-- No update policy: files are never overwritten.

create table public.group_files (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  storage_path text not null unique,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  content_type text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint group_files_path_in_group check (storage_path like group_id::text || '/%')
);
create index group_files_group_idx on public.group_files(group_id, created_at desc);
create index group_files_uploaded_by_idx on public.group_files(uploaded_by);

alter table public.group_files enable row level security;

create policy "members read group file list"
  on public.group_files for select to authenticated
  using (app.is_group_member(group_id));

create policy "managers add group files"
  on public.group_files for insert to authenticated
  with check (app.can_manage_group(group_id) and uploaded_by = app.current_user_id());

create policy "managers remove group files"
  on public.group_files for delete to authenticated
  using (app.can_manage_group(group_id));

revoke all on public.group_files from anon, authenticated;
grant select, delete on public.group_files to authenticated;
grant insert (group_id, storage_path, name, content_type, size_bytes, uploaded_by) on public.group_files to authenticated;

create or replace function app.group_file_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.profiles where id = app.current_user_id() and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if (select count(*) from public.group_files where group_id = new.group_id) >= 200 then
    raise exception 'too_many_files' using errcode = 'P0015';
  end if;
  new.name := btrim(new.name);
  new.created_at := now();
  return new;
end;
$$;

create trigger group_files_guard before insert on public.group_files
  for each row execute function app.group_file_guard();
