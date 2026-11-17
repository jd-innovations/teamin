-- Security fix: the `notify` edge function only checked for a valid JWT, and the
-- public anon key passes that check. Anyone could POST a forged
-- { event, payload } with an arbitrary sender and text and push it to any
-- conversation's members.
--
-- Now:
--   1. A random shared secret lives in Vault (generated here, never written to
--      a file). app.notify() sends it in the x-notify-secret header.
--   2. The function fetches the same secret through a service-role-only RPC
--      and rejects requests without it.
--   3. Triggers send only the row id; the function re-reads the row itself, so
--      sender, text and recipients always come from the database.

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'notify_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'notify_secret',
      'Shared secret between app.notify() and the notify edge function');
  end if;
end;
$$;

-- Read by the edge function with the service role. Nobody else may call it.
create or replace function public.notify_shared_secret()
returns text
language sql
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'notify_secret' limit 1;
$$;

revoke execute on function public.notify_shared_secret() from public, anon, authenticated;
grant execute on function public.notify_shared_secret() to service_role;

create or replace function app.notify(p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_secret' limit 1;
  if v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://kgdljbqjioigdrcminlq.supabase.co/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      -- Public anon key: only satisfies the platform's JWT gate.
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtnZGxqYnFqaW9pZ2RyY21pbmxxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk0NjY0NjIsImV4cCI6MjEwNTA0MjQ2Mn0.wkP98nkuQ25K5auzBwpmkNxEoDbE9Ihrg_UvpQuQo6Q',
      'x-notify-secret', v_secret
    ),
    body := jsonb_build_object('event', p_event, 'payload', p_payload),
    timeout_milliseconds := 5000
  );
exception when others then
  -- Never let a notification problem fail the underlying write.
  null;
end;
$$;

-- Triggers now pass ids only.
create or replace function app.on_message_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app.notify('message', jsonb_build_object('id', new.id));
  return new;
end;
$$;

create or replace function app.on_group_member_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'member' then
    perform app.notify('group_join', jsonb_build_object('group_id', new.group_id, 'user_id', new.user_id));
  end if;
  return new;
end;
$$;

create or replace function app.on_wallet_redemption_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app.notify('wallet_redemption', jsonb_build_object('id', new.id));
  return new;
end;
$$;
