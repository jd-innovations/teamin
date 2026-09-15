-- Pin search_path on the remaining app functions (security linter 0011).
alter function app.current_user_id() set search_path = '';
alter function app.generate_join_code() set search_path = public;
