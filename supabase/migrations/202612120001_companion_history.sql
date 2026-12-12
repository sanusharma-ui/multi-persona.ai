-- Run once in the Supabase SQL editor before enabling cloud history.
create table if not exists public.companion_history (
  user_id uuid primary key references auth.users(id) on delete cascade,
  snapshot jsonb not null default '{"chats":[],"deleted":{},"preferences":{}}'::jsonb
);
alter table public.companion_history enable row level security;
revoke all on public.companion_history from anon, authenticated;

-- Atomic per-account merge. Ownership always comes from the verified JWT.
create or replace function public.sync_companion_history(incoming jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  saved jsonb;
  combined jsonb;
  tombstones jsonb;
  prefs jsonb;
begin
  if account is null or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required';
  end if;
  if jsonb_typeof(incoming->'chats') <> 'array' or octet_length(incoming::text) > 20000000 then
    raise exception 'Invalid history payload';
  end if;
  insert into public.companion_history(user_id) values(account) on conflict do nothing;
  select snapshot into saved from public.companion_history where user_id = account for update;
  select coalesce(jsonb_object_agg(key, stamp), '{}'::jsonb) into tombstones from (
    select key, max(value::text::numeric) as stamp from (
      select * from jsonb_each(coalesce(saved->'deleted', '{}'::jsonb))
      union all select * from jsonb_each(coalesce(incoming->'deleted', '{}'::jsonb))
    ) d group by key
  ) t;
  select coalesce(jsonb_agg(chat), '[]'::jsonb) into combined from (
    select distinct on (chat->>'id') chat from (
      select value as chat from jsonb_array_elements(saved->'chats')
      union all select value from jsonb_array_elements(incoming->'chats')
    ) c where not (tombstones ? (chat->>'id'))
    order by chat->>'id', (chat->>'updated')::numeric desc
  ) latest;
  prefs := coalesce(saved->'preferences', '{}'::jsonb);
  if coalesce((incoming->'preferences'->>'updated')::numeric, 0) > coalesce((prefs->>'updated')::numeric, 0) then
    prefs := incoming->'preferences';
  end if;
  saved := jsonb_build_object('chats', combined, 'deleted', tombstones, 'preferences', prefs);
  update public.companion_history set snapshot = saved where user_id = account;
  return saved;
end $$;
revoke all on function public.sync_companion_history(jsonb) from public, anon;
grant execute on function public.sync_companion_history(jsonb) to authenticated;
