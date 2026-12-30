-- `my_groups` also says how far each group's log goes, so a phone coming back to its home screen
-- asks once and pulls only the groups it is behind on. Postgres can't add a column to what a
-- function returns, so this drops the function and makes it again. An older version of the app
-- ignores the new column, and the app works without it: it then pulls every group, as before.

drop function public.my_groups();

-- The groups the caller is in, on any device, with the code that opens each and the last `seq`.
create function public.my_groups()
returns table (group_id uuid, invite_code text, head bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.invite_code, g.head
  from public.memberships m
  join public.groups g on g.id = m.group_id
  where m.user_id = (select auth.uid())
  order by m.joined_at, g.id;
$$;

revoke execute on function public.my_groups() from public, anon, authenticated;
grant execute on function public.my_groups() to authenticated;
