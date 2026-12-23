-- Days and reminders: whose day it is, when a reminder comes back, and who
-- hears about it.
--
--   * user_settings.timezone_chosen: whether the person picked their time zone.
--     Every row starts as 'Australia/Sydney', so the zone alone can't say.
--   * insurance_policies_sync_reminder and care_jobs_sync_reminder: when the
--     date a reminder is about moves, a new reminder is due, whatever happened
--     to the last one. An edit to anything else changes only what it is about,
--     so the person and the day picked in Tasks stay.
--   * household_tasks_care_done: a job done early moves past the date it was
--     due on, once, so its next reminder comes and no cycle is skipped.
--   * morning_reminder_pushes: to-do and event reminders go out in each
--     person's own morning, once a day, instead of at one UTC hour.
--   * tg_notify_task_assigned also says who made the change, so nobody gets a
--     push for a to-do they gave themselves.
--   * Someone who leaves a household leaves its bin rotation too, and the
--     turns of the others stay where they were.
--
-- Safe before the matching app ships: older apps ignore the new column, an
-- older notify-task-assigned ignores the new field, and the two new cron jobs
-- call functions with new names, so they do nothing until those deploy.

-- ---------------------------------------------------------------------------
-- Time zones

alter table public.user_settings
  add column if not exists timezone_chosen boolean not null default false;

-- Sydney was the only zone the app ever filled in, so any other was picked.
update public.user_settings set timezone_chosen = true
  where timezone <> 'Australia/Sydney' and not timezone_chosen;

-- The date in a time zone at an instant. A zone the database doesn't know
-- counts as the default, so a bad setting never blocks a save.
create or replace function public.zone_day(p_zone text, p_at timestamptz default now())
returns date
language plpgsql
stable
set search_path = public
as $$
begin
  return (p_at at time zone coalesce(nullif(p_zone, ''), 'Australia/Sydney'))::date;
exception when invalid_parameter_value then
  return (p_at at time zone 'Australia/Sydney')::date;
end;
$$;

-- The date where a person is: today, or the day an instant fell on.
create or replace function public.person_day(p_user uuid, p_at timestamptz default now())
returns date
language sql
stable
set search_path = public
as $$
  select public.zone_day((select timezone from user_settings where user_id = p_user), p_at);
$$;

revoke execute on function public.zone_day(text, timestamptz) from public, anon, authenticated;
revoke execute on function public.person_day(uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Insurance renewals

create or replace function public.insurance_policies_sync_reminder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  want boolean;
  wanted boolean;
  key text;
  due date;
  keep_id uuid;
  label text;
begin
  -- Cancelling and cancelled policies don't renew.
  want := not new.deleted and new.status in ('active', 'to_check') and new.remind and new.renews_on is not null;

  if not want then
    update household_tasks
      set deleted = true
      where group_id = new.group_id
        and template_key like 'insurance-renewal:' || new.id || ':%'
        and not done and not deleted;
    return null;
  end if;

  wanted := tg_op = 'UPDATE'
    and not old.deleted and old.status in ('active', 'to_check') and old.remind and old.renews_on is not null;
  key := 'insurance-renewal:' || new.id || ':' || to_char(new.renews_on, 'YYYY-MM-DD');
  due := greatest(new.renews_on - new.remind_days_before, person_day(coalesce(auth.uid(), new.created_by)));
  label := 'Check the ' || new.title || ' renewal';

  select id into keep_id
    from household_tasks
    where group_id = new.group_id
      and template_key like 'insurance-renewal:' || new.id || ':%'
      and not done and not deleted
    order by (template_key = key) desc, updated_at desc
    limit 1;

  if wanted and old.renews_on = new.renews_on then
    -- The same renewal: a finished or deleted reminder stays that way, and an
    -- open one follows only what changed on the policy.
    update household_tasks
      set title = case when old.title is distinct from new.title then label else title end,
          due_date = case when old.remind_days_before is distinct from new.remind_days_before then due else due_date end,
          private = case when old.private is distinct from new.private then new.private else private end,
          assigned_to = case
            when new.private and (not old.private or old.created_by is distinct from new.created_by) then new.created_by
            else assigned_to end
      where id = keep_id
        and (old.title is distinct from new.title
             or old.remind_days_before is distinct from new.remind_days_before
             or old.private is distinct from new.private
             or old.created_by is distinct from new.created_by);
    return null;
  end if;

  if keep_id is null then
    -- A reminder already finished for this renewal stays finished.
    if exists (select 1 from household_tasks where group_id = new.group_id and template_key = key and done and not deleted) then
      return null;
    end if;
    insert into household_tasks (group_id, title, due_date, recurrence_days, done, assigned_to, private, template_key, notes, sort_order)
      values (new.group_id, label, due, null, false, case when new.private then new.created_by end, new.private, key, 'From Insurance.', 0);
  else
    update household_tasks
      set title = case when old.title is distinct from new.title then label else title end,
          due_date = due, template_key = key, private = new.private,
          assigned_to = case when new.private then new.created_by else assigned_to end
      where id = keep_id;
    update household_tasks
      set deleted = true
      where group_id = new.group_id
        and template_key like 'insurance-renewal:' || new.id || ':%'
        and not done and not deleted and id <> keep_id;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Home care jobs

create or replace function public.care_jobs_sync_reminder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  want boolean;
  wanted boolean;
  key text;
  due date;
  keep_id uuid;
begin
  want := not new.deleted and new.state = 'active' and new.remind and new.next_due is not null;

  if not want then
    update household_tasks
      set deleted = true
      where group_id = new.group_id
        and template_key like 'care-reminder:' || new.id || ':%'
        and not done and not deleted;
    return null;
  end if;

  wanted := tg_op = 'UPDATE' and not old.deleted and old.state = 'active' and old.remind and old.next_due is not null;
  key := 'care-reminder:' || new.id || ':' || to_char(new.next_due, 'YYYY-MM-DD');
  due := greatest(new.next_due - new.remind_days_before, person_day(coalesce(auth.uid(), new.created_by)));

  -- Prefer the task already keyed for this due date (an undo reopens it).
  select id into keep_id
    from household_tasks
    where group_id = new.group_id
      and template_key like 'care-reminder:' || new.id || ':%'
      and not done and not deleted
    order by (template_key = key) desc, updated_at desc
    limit 1;

  if wanted and old.next_due = new.next_due then
    -- The same date: a finished or deleted reminder stays that way, and an
    -- open one follows only what changed on the job.
    update household_tasks
      set title = case when old.title is distinct from new.title then new.title else title end,
          due_date = case when old.remind_days_before is distinct from new.remind_days_before then due else due_date end,
          assigned_to = case when old.assigned_to is distinct from new.assigned_to then new.assigned_to else assigned_to end
      where id = keep_id
        and (old.title is distinct from new.title
             or old.remind_days_before is distinct from new.remind_days_before
             or old.assigned_to is distinct from new.assigned_to);
    return null;
  end if;

  if keep_id is null then
    insert into household_tasks (group_id, title, due_date, recurrence_days, done, assigned_to, private, template_key, notes, sort_order)
      values (new.group_id, new.title, due, null, false, new.assigned_to, false, key, 'From Home care.', 0);
  else
    -- A task an undo reopened is already on this date: its day stays as it was.
    update household_tasks
      set title = case when old.title is distinct from new.title then new.title else title end,
          due_date = case when template_key = key then due_date else due end,
          assigned_to = case when old.assigned_to is distinct from new.assigned_to then new.assigned_to else assigned_to end,
          template_key = key
      where id = keep_id;
    update household_tasks
      set deleted = true
      where group_id = new.group_id
        and template_key like 'care-reminder:' || new.id || ':%'
        and not done and not deleted and id <> keep_id;
  end if;
  return null;
end;
$$;

-- Finishing a care reminder task finishes the job; reopening it undoes that.
create or replace function public.household_tasks_care_done()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  job care_jobs%rowtype;
  job_id uuid;
  rest text;
  done_on date;
  next_on date;
  lead_from date;
  remind_on date;
  today date;
  last_entry jsonb;
  log jsonb;
begin
  if new.template_key is null or new.template_key not like 'care-reminder:%' then
    return null;
  end if;
  if old.done is not distinct from new.done then
    return null;
  end if;

  rest := substr(new.template_key, length('care-reminder:') + 1);
  begin
    job_id := split_part(rest, ':', 1)::uuid;
  exception when others then
    return null;
  end;

  select * into job from care_jobs where id = job_id and group_id = new.group_id;
  if not found then
    return null;
  end if;

  if new.done then
    done_on := person_day(new.completed_by, coalesce(new.completed_at, now()));
    -- The same rule as core careDonePatch: the first finish in the run-up to
    -- the due date is for that date, so it moves to the one after. Any other
    -- finish never moves the date back, and never skips one.
    next_on := care_next_due(job.every_n, job.every_unit, job.season_month, done_on);
    if next_on <= job.next_due then
      lead_from := case
        when job.season_month is not null then job.next_due - interval '3 months'
        when job.every_unit = 'day' then job.next_due - job.every_n
        when job.every_unit = 'week' then job.next_due - job.every_n * 7
        when job.every_unit = 'year' then job.next_due - make_interval(years => job.every_n)
        else job.next_due - make_interval(months => job.every_n)
      end;
      if done_on >= lead_from and (job.last_done is null or job.last_done < lead_from) then
        next_on := care_next_due(job.every_n, job.every_unit, job.season_month, job.next_due);
      else
        next_on := job.next_due;
      end if;
    end if;
    log := job.done_log || jsonb_build_array(jsonb_build_object(
      'on', to_char(done_on, 'YYYY-MM-DD'),
      'by', new.completed_by,
      'prev_due', case when job.next_due is null then null else to_char(job.next_due, 'YYYY-MM-DD') end,
      'task_id', new.id
    ));
    -- Keep the last 20 (core CARE_LOG_MAX).
    if jsonb_array_length(log) > 20 then
      select coalesce(jsonb_agg(e order by i), '[]'::jsonb) into log
        from jsonb_array_elements(log) with ordinality as t(e, i)
        where i > jsonb_array_length(log) - 20;
    end if;
    update care_jobs
      set done_log = log, last_done = greatest(job.last_done, done_on), next_due = next_on
      where id = job.id;
    -- The date stayed, and this was its reminder: it still needs one. On the
    -- day itself once the usual reminder day has come, so it isn't back at once.
    if next_on = job.next_due and job.state = 'active' and job.remind and not job.deleted
      and not exists (
        select 1 from household_tasks
          where group_id = new.group_id
            and template_key like 'care-reminder:' || job.id || ':%'
            and not done and not deleted
      ) then
      today := person_day(new.completed_by);
      remind_on := next_on - job.remind_days_before;
      if remind_on <= today then
        remind_on := greatest(next_on, today);
      end if;
      insert into household_tasks (group_id, title, due_date, recurrence_days, done, assigned_to, private, template_key, notes, sort_order)
        values (new.group_id, job.title, remind_on, null, false, job.assigned_to, false,
                'care-reminder:' || job.id || ':' || to_char(next_on, 'YYYY-MM-DD'), 'From Home care.', 0);
    end if;
  else
    last_entry := job.done_log -> -1;
    if last_entry is null or last_entry ->> 'task_id' is distinct from new.id::text then
      return null;
    end if;
    log := job.done_log - (jsonb_array_length(job.done_log) - 1);
    update care_jobs
      set done_log = log,
          last_done = (select max(nullif(e ->> 'on', '')::date) from jsonb_array_elements(log) as e),
          next_due = nullif(last_entry ->> 'prev_due', '')::date
      where id = job.id;
    -- The date didn't move, so this one takes over from the reminder made for it.
    if last_entry ->> 'prev_due' = to_char(job.next_due, 'YYYY-MM-DD') then
      update household_tasks
        set deleted = true
        where group_id = new.group_id
          and template_key like 'care-reminder:' || job.id || ':%'
          and not done and not deleted and id <> new.id;
    end if;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- "Assigned to you"

create or replace function public.tg_notify_task_assigned()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.notify_edge_function(
    'notify-task-assigned',
    jsonb_build_object('type', 'UPDATE', 'record', to_jsonb(new), 'old_record', to_jsonb(old), 'actor', auth.uid())
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bin turns

-- Takes people out of a plan's rotation. Turns count weeks from the anchor over
-- the whole list (core binTurn), so a shorter list on the old anchor would hand
-- the coming collection to someone else. The list starts again at whoever has
-- the coming collection (the next one along, when that person left).
create or replace function public.bin_rotation_drop(p_plan uuid, p_gone uuid[])
returns void
language plpgsql
set search_path = public
as $$
declare
  plan bin_plans%rowtype;
  n integer;
  today date;
  coming date;
  weeks integer := 0;
  kept uuid[];
begin
  select * into plan from bin_plans where id = p_plan for update;
  n := coalesce(array_length(plan.rotation, 1), 0);
  if n = 0 then
    return;
  end if;

  if plan.rotation_anchor is not null then
    today := zone_day(plan.timezone);
    -- The next day a bin is due (core collectsOn). A one-off move of a day or
    -- two stays in its week, so bin_changes doesn't matter here.
    select min(d.day) into coming
      from bin_streams s
      cross join lateral (
        select today + i as day from generate_series(0, 7 * greatest(1, s.every_weeks) - 1) as i
      ) d
      where s.group_id = plan.group_id and not s.deleted
        and extract(dow from d.day) = s.weekday
        and mod(floor((d.day - s.anchor_date) / 7.0)::integer, greatest(1, s.every_weeks)) = 0;
    weeks := floor((coalesce(coming, today) - plan.rotation_anchor) / 7.0);
  end if;

  kept := array(
    select r.user_id
      from unnest(plan.rotation) with ordinality as r(user_id, place)
      where not (r.user_id = any(p_gone))
      order by mod(mod(r.place::integer - 1 - weeks, n) + n, n)
  );
  update bin_plans
    set rotation = kept,
        rotation_anchor = case when array_length(kept, 1) > 1 then plan.rotation_anchor + weeks * 7 end
    where id = p_plan;
end;
$$;

revoke execute on function public.bin_rotation_drop(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.group_members_leave_bin_rotation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform bin_rotation_drop(p.id, array[old.user_id])
    from bin_plans p
    where p.group_id = old.group_id and old.user_id = any(p.rotation);
  return old;
end;
$$;

revoke execute on function public.group_members_leave_bin_rotation() from public, anon, authenticated;

drop trigger if exists group_members_leave_bin_rotation on public.group_members;
create trigger group_members_leave_bin_rotation
  after delete on public.group_members
  for each row execute function public.group_members_leave_bin_rotation();

-- People who left before this.
select public.bin_rotation_drop(g.id, g.gone)
  from (
    select p.id, array_agg(distinct r.user_id) as gone
      from public.bin_plans p
      cross join lateral unnest(p.rotation) as r(user_id)
      where not exists (select 1 from public.group_members m where m.group_id = p.group_id and m.user_id = r.user_id)
      group by p.id
  ) g;

-- ---------------------------------------------------------------------------
-- To-do and event reminders in each person's own morning

-- One row per person, kind of reminder and local day, so nothing goes twice
-- when the clocks or the person's time zone change.
create table if not exists public.morning_reminder_pushes (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('tasks', 'events')),
  local_date date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, local_date)
);
-- Only the server reads or writes it: no policies, and no grant to anon or authenticated.
grant select, insert, update, delete on public.morning_reminder_pushes to service_role;
alter table public.morning_reminder_pushes enable row level security;

-- The old jobs ran at 22:00 UTC. The day that last run was for counts as sent,
-- so nobody hears it again this morning.
insert into public.morning_reminder_pushes (user_id, kind, local_date)
  select d.user_id, k.kind,
         public.person_day(d.user_id, (date_trunc('day', (now() - interval '22 hours') at time zone 'utc') + interval '22 hours') at time zone 'utc')
    from (select user_id from public.push_subscriptions union select user_id from public.device_push_tokens) d
    cross join (values ('tasks'), ('events')) as k(kind)
  on conflict do nothing;

do $$
declare
  job record;
begin
  for job in
    select jobname from cron.job
      where jobname in ('notify-due-tasks-daily', 'notify-upcoming-events-daily',
                        'notify-due-reminders', 'notify-event-reminders', 'morning-reminder-prune')
  loop
    perform cron.unschedule(job.jobname);
  end loop;
  -- New function names: the old functions push to everyone on every call, so
  -- they must never run every 15 minutes while the new ones deploy.
  perform cron.schedule(
    'notify-due-reminders',
    '*/15 * * * *',
    $cron$ select public.notify_edge_function('notify-due-reminders', '{}'::jsonb) $cron$
  );
  perform cron.schedule(
    'notify-event-reminders',
    '*/15 * * * *',
    $cron$ select public.notify_edge_function('notify-event-reminders', '{}'::jsonb) $cron$
  );
  -- Old rows are only there to stop a second push the same day.
  perform cron.schedule(
    'morning-reminder-prune',
    '23 3 * * *',
    $cron$ delete from public.morning_reminder_pushes where local_date < current_date - 7 $cron$
  );
exception when others then
  raise notice 'pg_cron not available; schedule notify-due-reminders and notify-event-reminders manually. (%)', sqlerrm;
end $$;
