-- Puts right the homes that joining and leaving left behind before
-- 20261223120000: homes with no owner, devices and rows of people who moved on.
-- Its own file, so the locks that the storage policies there take on the
-- sign-in tables are gone before this reads every person, and the rows get
-- their time from the handle_times of 20261223130000.
--
-- Safe ahead of its code, and a second run finds nothing to do.

update public.group_members m set role = 'owner'
from (
  select distinct on (g.group_id) g.group_id, g.user_id
  from public.group_members g
  where not exists (select 1 from public.group_members o where o.group_id = g.group_id and o.role = 'owner')
  order by g.group_id, g.joined_at, g.user_id
) heir
where m.group_id = heir.group_id and m.user_id = heir.user_id;

update public.device_push_tokens t set group_id = now_in.group_id
from (select distinct on (user_id) user_id, group_id from public.group_members order by user_id, joined_at desc) now_in
where now_in.user_id = t.user_id
  and not exists (select 1 from public.group_members m where m.user_id = t.user_id and m.group_id = t.group_id);
select public.household_takes_push(array_agg(t.id), now_in.group_id)
from public.push_subscriptions t
join (select distinct on (user_id) user_id, group_id from public.group_members order by user_id, joined_at desc) now_in on now_in.user_id = t.user_id
where not exists (select 1 from public.group_members m where m.user_id = t.user_id and m.group_id = t.group_id)
group by now_in.group_id;

-- Shared rows still under the name of someone who left. A second run finds none.
select public.household_hands_over_left();

-- "Just me" rows left in a household their person is no longer in. An old row
-- that a newer rule refuses keeps that person's rows where they are, and never
-- stops the update.
do $$
declare
  someone record;
begin
  for someone in select distinct on (user_id) user_id, group_id from public.group_members order by user_id, joined_at desc loop
    begin
      perform public.household_collects_own(someone.user_id, someone.group_id);
    exception when others then
      raise warning 'household_collects_own: %', sqlerrm;
    end;
  end loop;
end;
$$;
