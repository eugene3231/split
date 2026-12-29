-- A poke for a push of one change now carries the change, so a phone that is only that change
-- behind need not ask for it. The poke still says which group and how far, as before.

-- The policy named only the topic being joined. Now that a message holds what people wrote, a
-- user may read their own rows and no others, whatever asks.
alter policy split_hears_own_pokes on realtime.messages
  using (
    extension = 'broadcast'
    and topic = (select realtime.topic())
    and topic = 'user:' || (select auth.uid())::text
  );

do $$
begin
  if not has_table_privilege('realtime.messages', 'delete') then
    raise exception 'pokes would leave what people wrote in realtime.messages: % may not delete from it',
      current_user;
  end if;
end;
$$;

-- Realtime sends a message as it reads the insert from the write-ahead log, then keeps the row for
-- three days and replays it to whoever joins the topic again. So a row with a change in it is
-- deleted in the transaction that made it, and nobody ever sees it: `ops` stays the only table
-- that holds what people wrote, and someone who has left a group can read none of it. Unless
-- every row sent is found and deleted, all of them are undone and the poke goes without the change.
--
-- The op is built like a row of a pull, in UTC like one. Past 8 kB, or for more than one change,
-- the poke goes without it and phones pull.
create or replace function public.tell_members()
returns trigger
language plpgsql
set search_path = ''
set lock_timeout = '200ms'
set timezone = 'UTC'
as $$
declare
  v_poke jsonb := jsonb_build_object('group', new.id, 'seq', new.head);
  v_carrying jsonb;
  v_sent bigint;
  v_deleted bigint;
begin
  lock table only realtime.messages in row exclusive mode;

  if new.head = old.head + 1 then
    begin
      select v_poke || jsonb_build_object('op', jsonb_build_object(
        'id', o.id, 'seq', o.seq, 'at', o.at, 'change', o.change, 'user_id', o.user_id
      ))
      into v_carrying
      from public.ops o
      where o.group_id = new.id and o.seq = new.head and octet_length(o.change::text) <= 8192;

      if found then
        perform realtime.send(v_carrying, 'ops', 'user:' || m.user_id, true)
        from public.memberships m
        where m.group_id = new.id;
        get diagnostics v_sent = row_count;

        delete from realtime.messages s
        using public.memberships m
        where m.group_id = new.id
          and s.topic = 'user:' || m.user_id
          and s.inserted_at >= now()::timestamp
          and s.payload @> v_carrying;
        get diagnostics v_deleted = row_count;
        if v_deleted <> v_sent then
          raise exception 'sent % messages and deleted %', v_sent, v_deleted;
        end if;
        return null;
      end if;
    exception when others then
      raise warning 'tell_members, sending without the change: %', sqlerrm;
    end;
  end if;

  perform realtime.send(v_poke, 'ops', 'user:' || m.user_id, true)
  from public.memberships m
  where m.group_id = new.id;
  return null;
exception when others then
  raise warning 'tell_members: %', sqlerrm;
  return null;
end;
$$;
