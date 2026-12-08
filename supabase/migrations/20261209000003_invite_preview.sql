-- Team preview for invite links opened before sign-in (docs/invite-preview-design.md, flow plan Batch D).
-- The public `invite-preview` edge function (verify_jwt off) calls invite_preview_service with the service role. It
-- returns a team's name, sport, cover photo and whether it approves members, and nothing for an unknown code.
-- Every lookup counts toward a per-visitor limit (30 an hour, keyed by an HMAC of the IP, never the IP itself) and a
-- global limit (3000 an hour), so the preview can't be used to sweep codes.

create table public.invite_preview_hits (
  id bigint generated always as identity primary key,
  visitor text not null,
  found boolean not null,
  at timestamptz not null default now()
);
create index invite_preview_hits_visitor_at on public.invite_preview_hits (visitor, at desc);
create index invite_preview_hits_at on public.invite_preview_hits (at desc);
alter table public.invite_preview_hits enable row level security;
revoke all on public.invite_preview_hits from anon, authenticated;

create or replace function public.invite_preview_service(p_code text, p_visitor text)
returns table (status text, name text, sport text, cover_image_url text, approve_members boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group public.groups;
  v_found boolean;
begin
  if p_visitor is null or length(p_visitor) < 16 then
    raise exception 'bad_visitor' using errcode = '22023';
  end if;
  if (select count(*) from public.invite_preview_hits where at > now() - interval '1 hour') >= 3000
     or (select count(*) from public.invite_preview_hits where visitor = p_visitor and at > now() - interval '1 hour') >= 30 then
    return query select 'rate_limited'::text, null::text, null::text, null::text, null::boolean;
    return;
  end if;

  select * into v_group from public.groups g where g.join_code_key = app.join_code_lookup_key(p_code);
  v_found := found;
  insert into public.invite_preview_hits (visitor, found) values (p_visitor, v_found);
  if not v_found then
    return query select 'not_found'::text, null::text, null::text, null::text, null::boolean;
    return;
  end if;
  return query select 'found'::text, v_group.name, v_group.sport, v_group.cover_image_url, v_group.approve_members;
end;
$$;

revoke execute on function public.invite_preview_service(text, text) from public, anon, authenticated;
grant execute on function public.invite_preview_service(text, text) to service_role;

-- Hits older than a day aren't needed for the limits.
create or replace function app.prune_invite_preview_hits()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.invite_preview_hits where at < now() - interval '1 day';
$$;
revoke execute on function app.prune_invite_preview_hits() from public, anon, authenticated;

select cron.schedule('invite-preview-prune', '41 3 * * *', 'select app.prune_invite_preview_hits()');
