-- Team tools, feature 7: sign-up slots on an event (snacks, volunteers, carpool seats).
-- Managers create and delete slots; members claim and release their own spot through RPCs that
-- lock the slot row, so a slot can't be oversubscribed.

create table public.event_slots (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  spots integer not null default 1 check (spots between 1 and 50),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index event_slots_event_idx on public.event_slots(event_id, position);

create table public.event_slot_claims (
  slot_id uuid not null references public.event_slots(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key (slot_id, user_id)
);
create index event_slot_claims_user_idx on public.event_slot_claims(user_id);

alter table public.event_slots enable row level security;
alter table public.event_slot_claims enable row level security;

create policy "members read slots"
  on public.event_slots for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and app.is_group_member(e.group_id)));

create policy "managers add slots"
  on public.event_slots for insert to authenticated
  with check (exists (select 1 from public.events e where e.id = event_id and app.can_manage_group(e.group_id)));

create policy "managers delete slots"
  on public.event_slots for delete to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and app.can_manage_group(e.group_id)));

create policy "members read claims"
  on public.event_slot_claims for select to authenticated
  using (exists (
    select 1 from public.event_slots s join public.events e on e.id = s.event_id
    where s.id = slot_id and app.is_group_member(e.group_id)
  ));

revoke all on public.event_slots from anon, authenticated;
revoke all on public.event_slot_claims from anon, authenticated;
grant select, delete on public.event_slots to authenticated;
grant insert (event_id, label, spots, position) on public.event_slots to authenticated;
grant select on public.event_slot_claims to authenticated;

-- At most 20 slots per event; trims the label; banned accounts can't add slots.
create or replace function app.event_slot_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.profiles where id = app.current_user_id() and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if (select count(*) from public.event_slots where event_id = new.event_id) >= 20 then
    raise exception 'too_many_slots' using errcode = 'P0013';
  end if;
  new.label := btrim(new.label);
  new.created_at := now();
  return new;
end;
$$;

create trigger event_slots_guard before insert on public.event_slots
  for each row execute function app.event_slot_guard();

create or replace function public.claim_slot(p_slot_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := app.current_user_id();
  v_slot public.event_slots;
  v_group uuid;
begin
  select * into v_slot from public.event_slots where id = p_slot_id for update;
  if not found then
    raise exception 'slot_not_found' using errcode = 'P0002';
  end if;
  select group_id into v_group from public.events where id = v_slot.event_id;
  if v_me is null or not app.is_group_member(v_group, v_me) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_me and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if exists (select 1 from public.event_slot_claims where slot_id = p_slot_id and user_id = v_me) then
    return;
  end if;
  if (select count(*) from public.event_slot_claims where slot_id = p_slot_id) >= v_slot.spots then
    raise exception 'slot_full' using errcode = 'P0014';
  end if;
  insert into public.event_slot_claims (slot_id, user_id) values (p_slot_id, v_me);
end;
$$;

create or replace function public.release_slot(p_slot_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.event_slot_claims where slot_id = p_slot_id and user_id = app.current_user_id();
$$;

revoke execute on function public.claim_slot(uuid) from public, anon;
revoke execute on function public.release_slot(uuid) from public, anon;
grant execute on function public.claim_slot(uuid) to authenticated;
grant execute on function public.release_slot(uuid) to authenticated;
