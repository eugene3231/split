-- The read rules on ops and groups look up the caller's groups once per query, not once per row.
-- With `is_member` a query with no filter, from any signed-in stranger, made the server check
-- every row in the table. It changes how rows are found, never which ones the caller may read.

-- Security definer because nobody may select memberships. Tells the caller only their own groups.
create function public.my_group_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.group_id
  from public.memberships m
  where m.user_id = (select auth.uid());
$$;

revoke execute on function public.my_group_ids() from public, anon, authenticated;
grant execute on function public.my_group_ids() to authenticated;

-- `any (array(...))` lets Postgres find the caller's rows by index. `in (select ...)` would not:
-- it reads the whole table and drops each row.
alter policy groups_select_member on public.groups
  using (id = any (array(select public.my_group_ids())));

alter policy ops_select_member on public.ops
  using (group_id = any (array(select public.my_group_ids())));
