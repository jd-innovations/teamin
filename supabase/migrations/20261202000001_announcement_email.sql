-- Announcements can also be emailed to every member (docs/team-tools-design.md, "Email everyone").
-- The poster sets email_all; the notify function then emails each member who allows email and team updates,
-- whether or not push reaches them. Admins never see addresses; each email goes to one person, from TeamIn,
-- with no reply address. At most 3 emailed announcements per group per day (on top of the 10-a-day limit).

alter table public.announcements add column email_all boolean not null default false;

grant insert (email_all) on public.announcements to authenticated;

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
  if new.email_all and (select count(*) from public.announcements
      where group_id = new.group_id and email_all and created_at > now() - interval '1 day') >= 3 then
    raise exception 'announcement_email_limit' using errcode = '54000';
  end if;
  new.body := btrim(new.body);
  new.created_at := now();
  return new;
end;
$$;
