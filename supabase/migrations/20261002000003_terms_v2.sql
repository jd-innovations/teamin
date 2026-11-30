-- Terms version 2 (lessons section, docs/lessons-design.md). Applied right after the app update that shows version 2,
-- so nobody is asked for terms their app can't show. Posting requires it from then on (app.assert_not_banned).
create or replace function app.current_terms_version()
returns integer
language sql
immutable
set search_path = ''
as $$ select 2 $$;
