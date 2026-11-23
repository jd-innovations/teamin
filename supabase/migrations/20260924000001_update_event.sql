-- Editing events. update_event() changes one occurrence, or with p_following also the later
-- occurrences of its series (everything except their dates). Managers only. When the time or
-- the place changes it sends one `event_updated` notification (notify edge function).

alter table public.events
  add column updated_at timestamptz,
  add column updated_by uuid references public.profiles(id) on delete set null;
create index events_updated_by_idx on public.events(updated_by);

create or replace function public.update_event(
  p_event_id uuid,
  p_title text,
  p_kind public.event_kind,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_location_name text,
  p_address text,
  p_latitude double precision,
  p_longitude double precision,
  p_capacity integer,
  p_notes text,
  p_following boolean default false
)
returns setof public.events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := app.current_user_id();
  v_event public.events;
  v_moved boolean;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  if v_me is null or not app.can_manage_group(v_event.group_id, v_me) then
    raise exception 'not_a_manager' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_me and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;

  v_moved := v_event.starts_at is distinct from p_starts_at
          or v_event.ends_at is distinct from p_ends_at
          or v_event.location_name is distinct from btrim(p_location_name)
          or v_event.address is distinct from btrim(coalesce(p_address, ''));

  update public.events set
    title = btrim(p_title),
    kind = p_kind,
    starts_at = p_starts_at,
    ends_at = p_ends_at,
    location_name = btrim(p_location_name),
    address = btrim(coalesce(p_address, '')),
    latitude = p_latitude,
    longitude = p_longitude,
    capacity = p_capacity,
    notes = btrim(coalesce(p_notes, '')),
    -- Only games keep a result.
    opponent = case when p_kind = 'game' then opponent else '' end,
    score_us = case when p_kind = 'game' then score_us end,
    score_them = case when p_kind = 'game' then score_them end,
    updated_at = now(),
    updated_by = v_me
  where id = p_event_id;

  if p_following and v_event.series_id is not null then
    update public.events set
      title = btrim(p_title),
      kind = p_kind,
      location_name = btrim(p_location_name),
      address = btrim(coalesce(p_address, '')),
      latitude = p_latitude,
      longitude = p_longitude,
      capacity = p_capacity,
      notes = btrim(coalesce(p_notes, '')),
      opponent = case when p_kind = 'game' then opponent else '' end,
      score_us = case when p_kind = 'game' then score_us end,
      score_them = case when p_kind = 'game' then score_them end,
      updated_at = now(),
      updated_by = v_me
    where series_id = v_event.series_id and starts_at > v_event.starts_at;
  end if;

  if v_moved then
    perform app.notify('event_updated', jsonb_build_object('id', p_event_id));
  end if;

  return query
    select * from public.events
    where id = p_event_id
       or (p_following and v_event.series_id is not null and series_id = v_event.series_id and starts_at > v_event.starts_at)
    order by starts_at;
end;
$$;

revoke execute on function public.update_event(uuid, text, public.event_kind, timestamptz, timestamptz, text, text, double precision, double precision, integer, text, boolean) from public, anon;
grant execute on function public.update_event(uuid, text, public.event_kind, timestamptz, timestamptz, text, text, double precision, double precision, integer, text, boolean) to authenticated;
