-- Cap how fast one person can file reports so the moderation queue can't be
-- flooded. Counts both report tables together: at most 20 per rolling hour.
-- Message and listing/user reports raise SQLSTATE 54000 (rate_limited).

create or replace function app.assert_report_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent int;
begin
  select (select count(*) from public.message_reports where reporter_id = new.reporter_id and created_at > now() - interval '1 hour')
       + (select count(*) from public.content_reports where reporter_id = new.reporter_id and created_at > now() - interval '1 hour')
    into recent;
  if recent >= 20 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  return new;
end;
$$;

revoke execute on function app.assert_report_rate() from public, anon, authenticated;

create trigger message_reports_rate_limit before insert on public.message_reports
  for each row execute function app.assert_report_rate();
create trigger content_reports_rate_limit before insert on public.content_reports
  for each row execute function app.assert_report_rate();
