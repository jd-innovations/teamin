-- Email + password accounts (docs/password-sign-in-design.md).
--
-- The app only sets a password after the person proves they own the inbox. This backstop covers direct calls to the
-- Auth sign-up API: a password stored before the email was confirmed could belong to someone else who registered the
-- address first, so it's cleared at the moment the email is first confirmed through an emailed token
-- (confirmation_sent_at set). Accounts created and auto-confirmed by an admin get no email and keep their password.

create or replace function app.drop_unverified_password()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is null
     and new.email_confirmed_at is not null
     and old.confirmation_sent_at is not null
     and coalesce(old.encrypted_password, '') <> '' then
    new.encrypted_password := '';
  end if;
  return new;
end;
$$;

revoke execute on function app.drop_unverified_password() from public, anon, authenticated;

create trigger auth_users_drop_unverified_password
  before update of email_confirmed_at on auth.users
  for each row execute function app.drop_unverified_password();
