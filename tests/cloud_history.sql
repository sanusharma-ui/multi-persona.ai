-- Isolated PostgreSQL database only: stubs Supabase auth for migration tests.
\set ON_ERROR_STOP on
begin;
create schema auth;
create role anon;
create role authenticated;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
\ir ../supabase/migrations/202612120001_companion_history.sql
set local role authenticated;
set local test.uid = '00000000-0000-0000-0000-000000000001';
select public.sync_companion_history('{"chats":[{"id":"a","updated":1,"messages":[]}],"deleted":{}}');
do $$ begin
  if jsonb_array_length(public.sync_companion_history('{"chats":[],"deleted":{}}')->'chats') <> 1 then raise exception 'History not retained'; end if;
  if jsonb_array_length(public.sync_companion_history('{"chats":[],"deleted":{"a":2}}')->'chats') <> 0 then raise exception 'Deletion failed'; end if;
  if jsonb_array_length(public.sync_companion_history('{"chats":[{"id":"a","updated":99}],"deleted":{}}')->'chats') <> 0 then raise exception 'Deleted chat resurrected'; end if;
  begin
    perform * from public.companion_history;
    raise exception 'Direct table access allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
set local test.uid = '00000000-0000-0000-0000-000000000002';
do $$ begin
  if public.sync_companion_history('{"chats":[],"deleted":{}}')->'deleted' <> '{}'::jsonb then raise exception 'Account data leaked'; end if;
end $$;
set local test.uid = '';
do $$ begin
  begin
    perform public.sync_companion_history('{"chats":[],"deleted":{}}');
    raise exception 'Missing identity accepted';
  exception when raise_exception then
    if sqlerrm <> 'Authentication required' then raise; end if;
  end;
end $$;
rollback;
