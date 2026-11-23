-- New accounts no longer take the part of their email before "@" as a display name: it leaked part
-- of the address to group members (and is random text for Apple's private relay). Without a name
-- from the provider they start as "New member"; the app then asks them to choose one.
-- docs/email-sign-in-design.md.
create or replace function app.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    'New member'
  );
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, left(v_name, 80), new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end;
$$;
