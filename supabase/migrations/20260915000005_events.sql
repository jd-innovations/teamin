-- Phase 3: events and availability responses with capacity + waitlist.

create type public.event_response_choice as enum ('yes', 'no', 'maybe');

create table public.events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz check (ends_at is null or ends_at > starts_at),
  location_name text not null check (char_length(location_name) between 1 and 120),
  address text not null default '' check (char_length(address) <= 300),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  capacity integer check (capacity is null or capacity >= 1),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index events_group_starts_idx on public.events(group_id, starts_at);

create table public.event_responses (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  response public.event_response_choice not null,
  guest_count integer not null default 0 check (guest_count between 0 and 20),
  notes text not null default '' check (char_length(notes) <= 500),
  waitlisted boolean not null default false,
  responded_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index event_responses_user_idx on public.event_responses(user_id);

-- ---------------------------------------------------------------------------
-- RLS: members of the event's group can read; admins create/edit/delete;
-- responses go through respond_to_event so capacity is enforced atomically.
-- ---------------------------------------------------------------------------
alter table public.events enable row level security;
alter table public.event_responses enable row level security;

create policy "group members can read events"
  on public.events for select
  using (app.is_group_member(group_id));

create policy "group admins can create events"
  on public.events for insert
  with check (app.is_group_admin(group_id) and created_by = app.current_user_id());

create policy "group admins can update events"
  on public.events for update
  using (app.is_group_admin(group_id))
  with check (app.is_group_admin(group_id));

create policy "group admins can delete events"
  on public.events for delete
  using (app.is_group_admin(group_id));

create policy "group members can read responses"
  on public.event_responses for select
  using (exists (select 1 from public.events e where e.id = event_id and app.is_group_member(e.group_id)));

create policy "users can delete their own response"
  on public.event_responses for delete
  using (user_id = app.current_user_id());

-- No direct insert/update policies: writes go through the RPC below.

-- ---------------------------------------------------------------------------
-- respond_to_event: upsert the caller's response. A "yes" that would exceed
-- capacity (counting guests) is stored as waitlisted. Row lock on the event
-- serialises concurrent responses so capacity cannot be oversubscribed.
-- ---------------------------------------------------------------------------
create or replace function public.respond_to_event(
  p_event_id uuid,
  p_response public.event_response_choice,
  p_guest_count integer default 0,
  p_notes text default ''
)
returns public.event_responses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := app.current_user_id();
  v_event public.events%rowtype;
  v_taken integer;
  v_guests integer := greatest(0, least(20, coalesce(p_guest_count, 0)));
  v_waitlisted boolean := false;
  v_row public.event_responses;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  if not app.is_group_member(v_event.group_id, v_user) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  if p_response <> 'yes' then
    v_guests := 0;
  elsif v_event.capacity is not null then
    select coalesce(sum(1 + guest_count), 0) into v_taken
    from public.event_responses
    where event_id = p_event_id and response = 'yes' and not waitlisted and user_id <> v_user;
    v_waitlisted := v_taken + 1 + v_guests > v_event.capacity;
  end if;

  insert into public.event_responses (event_id, user_id, response, guest_count, notes, waitlisted, responded_at)
  values (p_event_id, v_user, p_response, v_guests, coalesce(p_notes, ''), v_waitlisted, now())
  on conflict (event_id, user_id) do update
    set response = excluded.response,
        guest_count = excluded.guest_count,
        notes = excluded.notes,
        waitlisted = excluded.waitlisted,
        responded_at = excluded.responded_at
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.respond_to_event(uuid, public.event_response_choice, integer, text) to anon, authenticated;

-- Responses joined to profile names; inherits event_responses policies.
create view public.event_response_details
with (security_invoker = true)
as
  select r.event_id, r.user_id, r.response, r.guest_count, r.notes, r.waitlisted, r.responded_at,
         p.display_name, p.avatar_url
  from public.event_responses r
  join public.profiles p on p.id = r.user_id;
