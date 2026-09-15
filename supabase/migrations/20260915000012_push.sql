-- Phase 7: push notifications.
-- Devices register Expo push tokens; database triggers hand events to the
-- `notify` edge function (supabase/functions/notify), which looks up recipient
-- tokens with the service role and calls Expo's push API. Web push is deferred.

create extension if not exists pg_net with schema extensions;

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android', 'web')),
  updated_at timestamptz not null default now()
);

create index push_tokens_user_idx on public.push_tokens(user_id);

alter table public.push_tokens enable row level security;

create policy "users manage their own push tokens"
  on public.push_tokens for all
  using (user_id = app.current_user_id())
  with check (user_id = app.current_user_id());

-- ---------------------------------------------------------------------------
-- Outbound hook. The edge function verifies the bearer JWT (the project's anon
-- key is a valid JWT) and then acts with the service role from its own env.
-- Fire-and-forget: pg_net queues the request; failures never block the write.
-- ---------------------------------------------------------------------------
create or replace function app.notify(p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform net.http_post(
    url := 'https://kgdljbqjioigdrcminlq.supabase.co/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtnZGxqYnFqaW9pZ2RyY21pbmxxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk0NjY0NjIsImV4cCI6MjEwNTA0MjQ2Mn0.wkP98nkuQ25K5auzBwpmkNxEoDbE9Ihrg_UvpQuQo6Q'
    ),
    body := jsonb_build_object('event', p_event, 'payload', p_payload),
    timeout_milliseconds := 5000
  );
exception when others then
  -- Never let a notification problem fail the underlying write.
  null;
end;
$$;

-- New message → other conversation members.
create or replace function app.on_message_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app.notify('message', jsonb_build_object(
    'message_id', new.id,
    'conversation_id', new.conversation_id,
    'sender_id', new.sender_id,
    'body', left(new.body, 140)
  ));
  return new;
end;
$$;

create trigger messages_notify after insert on public.messages
  for each row execute function app.on_message_insert();

-- Someone joined a group → the group's admins.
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

create trigger group_members_notify after insert on public.group_members
  for each row execute function app.on_group_member_insert();

-- Wallet redemption confirmation → the redeeming user.
create or replace function app.on_wallet_redemption_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app.notify('wallet_redemption', jsonb_build_object('redemption_id', new.id, 'code_id', new.code_id, 'user_id', new.user_id));
  return new;
end;
$$;

create trigger wallet_redemptions_notify after insert on public.wallet_redemptions
  for each row execute function app.on_wallet_redemption_insert();
