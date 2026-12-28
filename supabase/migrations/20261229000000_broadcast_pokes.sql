-- Tells each member of a group once per push, by Realtime broadcast on a topic of their own.
-- Before this, Realtime read every new op from the publication and tested it against every open
-- subscription in the project.

-- `tell_members` hides every error, so without the right to write here each poke would be lost in
-- silence. It writes as the role that owns `append_ops`, which is the role that runs this file.
do $$
begin
  if not has_table_privilege('realtime.messages', 'insert')
    or row_security_active('realtime.messages')
    or not has_function_privilege('realtime.send(jsonb, text, text, boolean)', 'execute')
  then
    raise exception 'phones would never hear of new changes: % may not write to realtime.messages',
      current_user;
  end if;
end;
$$;

-- A phone may listen to its own user's topic and no other. There is no insert policy, so no phone
-- can send on any private topic: a poke comes from the function below or not at all.
create policy split_hears_own_pokes on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and (select realtime.topic()) = 'user:' || (select auth.uid())::text
  );

-- The poke says which group's log grew and how far, never what was written. Members are read as
-- the ops are written, so someone who has left hears nothing more and someone who joined hears.
-- `join_group` waits for a push that holds the group row, so whoever this misses pulls after it.
--
-- A poke only saves a phone from waiting for its next pull, so it never fails or holds up the
-- write. The table is locked once, before the sends, because `realtime.send` hides its own errors
-- and would wait out the timeout again for every member.
create function public.tell_members()
returns trigger
language plpgsql
set search_path = ''
set lock_timeout = '200ms'
as $$
begin
  lock table only realtime.messages in row exclusive mode;
  perform realtime.send(
    jsonb_build_object('group', new.id, 'seq', new.head), 'ops', 'user:' || m.user_id, true
  )
  from public.memberships m
  where m.group_id = new.id;
  return null;
exception when others then
  raise warning 'tell_members: %', sqlerrm;
  return null;
end;
$$;

revoke execute on function public.tell_members() from public, anon, authenticated;

-- `append_ops` and `create_group` each move the head once, however many ops they were given.
create trigger groups_tell_members
  after update of head on public.groups
  for each row
  when (new.head > old.head)
  execute function public.tell_members();

alter publication supabase_realtime drop table public.ops;
