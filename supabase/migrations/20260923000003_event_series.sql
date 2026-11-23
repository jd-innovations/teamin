-- Team tools, feature 1: repeating events. Each occurrence is an ordinary events row sharing a
-- series_id, so RSVPs, attendance, reminders and the calendar feed work per occurrence.
-- The client computes occurrence times in local time (keeps 6 PM at 6 PM across DST); the server
-- validates them. Both functions are SECURITY INVOKER: the events RLS policies (managers only)
-- decide who may insert or delete.

alter table public.events add column series_id uuid;
create index events_series_idx on public.events(series_id, starts_at) where series_id is not null;

create or replace function public.create_event_series(
  p_group_id uuid,
  p_title text,
  p_kind public.event_kind,
  p_location_name text,
  p_address text,
  p_latitude double precision,
  p_longitude double precision,
  p_capacity integer,
  p_notes text,
  p_starts timestamptz[],
  p_ends timestamptz[] default null
)
returns setof public.events
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_n integer := coalesce(array_length(p_starts, 1), 0);
  v_series uuid := case when coalesce(array_length(p_starts, 1), 0) > 1 then gen_random_uuid() end;
  v_row public.events;
  i integer;
begin
  if v_n < 1 or v_n > 52 then
    raise exception 'series_size' using errcode = '22023', hint = 'Between 1 and 52 occurrences.';
  end if;
  if p_ends is not null and coalesce(array_length(p_ends, 1), 0) <> v_n then
    raise exception 'series_ends_mismatch' using errcode = '22023';
  end if;
  for i in 1 .. v_n loop
    if p_starts[i] is null or (i > 1 and p_starts[i] <= p_starts[i - 1]) then
      raise exception 'series_order' using errcode = '22023';
    end if;
  end loop;
  if p_starts[v_n] - p_starts[1] > interval '366 days' then
    raise exception 'series_span' using errcode = '22023';
  end if;

  -- One INSERT per occurrence (not one multi-row insert) so the AFTER INSERT notify trigger can
  -- tell the first row of a series from the rest.
  for i in 1 .. v_n loop
    insert into public.events (group_id, title, kind, starts_at, ends_at, location_name, address, latitude, longitude,
                               capacity, notes, created_by, series_id)
    values (p_group_id, btrim(p_title), p_kind, p_starts[i], case when p_ends is null then null else p_ends[i] end,
            btrim(p_location_name), btrim(coalesce(p_address, '')), p_latitude, p_longitude, p_capacity,
            btrim(coalesce(p_notes, '')), app.current_user_id(), v_series)
    returning * into v_row;
    return next v_row;
  end loop;
end;
$$;

-- Deletes one event, or with p_following it and every later occurrence of its series.
create or replace function public.delete_event(p_event_id uuid, p_following boolean default false)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_event public.events;
  v_count integer;
begin
  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  if p_following and v_event.series_id is not null then
    delete from public.events where series_id = v_event.series_id and starts_at >= v_event.starts_at;
  else
    delete from public.events where id = p_event_id;
  end if;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return v_count;
end;
$$;

revoke execute on function public.create_event_series(uuid, text, public.event_kind, text, text, double precision, double precision, integer, text, timestamptz[], timestamptz[]) from public, anon;
revoke execute on function public.delete_event(uuid, boolean) from public, anon;
grant execute on function public.create_event_series(uuid, text, public.event_kind, text, text, double precision, double precision, integer, text, timestamptz[], timestamptz[]) to authenticated;
grant execute on function public.delete_event(uuid, boolean) to authenticated;
