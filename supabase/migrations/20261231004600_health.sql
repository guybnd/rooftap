-- Health module (packages/core/src/modules/health): checkups that come round,
-- like a dentist visit every six months.
--
-- health_checks holds one row per check, with the full Legend-State sync
-- contract. Its files are Documents files (document_links), its clinic is a
-- contact (contact_links), and its reminder is a to-do.
--
-- Who sees a check:
--   * private (the default): the person who added it, and the people they
--     share it with (shared_with).
--   * not private: the household. The app starts a check for someone with no
--     account, such as a child, this way.
-- Only the person who added a private check can share it, show it to the
-- household or delete it (health_checks_guard).
--
-- The reminder has two stages, each with its own key:
--   * `health-reminder:<id>:book:<next due>`: time to book. Ticking it only
--     says that it is dealt with: the visit is still to come.
--   * `health-reminder:<id>:visit:<booked day>`: the visit. Ticking it logs
--     the check as done and works out the next date. Reopening it undoes that.
-- It is as private as its check, for the person who added the check.
--
-- Additive and safe ahead of code: a new table, functions replaced with one
-- more branch, and checks and policies that only widen. The module is gated on
-- this migration with minSchema.

-- ── health_checks ───────────────────────────────────────────────────────────
create table if not exists health_checks (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  title text not null,
  -- What it is, for its picture. A newer app may send a kind an older one doesn't know.
  kind text not null default 'other',
  -- Who it is for when that person has no account ('Leo'). Null: created_by.
  person_name text,
  state text not null default 'active' check (state in ('active', 'paused')),
  every_n integer not null default 1 check (every_n between 1 and 999),
  every_unit text not null default 'year' check (every_unit in ('day', 'week', 'month', 'year')),
  next_due date,
  last_done date,
  -- The visit, once it is booked. The time is 'HH:MM', or null.
  booked_on date,
  booked_time text,
  remind boolean not null default true,
  remind_days_before integer not null default 21 check (remind_days_before between 0 and 365),
  done_log jsonb not null default '[]'::jsonb,
  notes text,
  private boolean not null default true,
  shared_with uuid[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.health_checks to anon, authenticated, service_role;

create index if not exists idx_health_checks_group_updated_at on health_checks(group_id, updated_at);

alter table health_checks enable row level security;

drop policy if exists "People a health check is for can see it" on health_checks;
create policy "People a health check is for can see it"
  on health_checks for select
  using (is_group_member(group_id) and (not private or created_by = auth.uid() or auth.uid() = any(shared_with)));
drop policy if exists "Members can add a health check" on health_checks;
create policy "Members can add a health check"
  on health_checks for insert
  with check (is_group_member(group_id) and (not private or created_by = auth.uid() or auth.uid() = any(shared_with)));
drop policy if exists "People a health check is for can change it" on health_checks;
create policy "People a health check is for can change it"
  on health_checks for update
  using (is_group_member(group_id) and (not private or created_by = auth.uid() or auth.uid() = any(shared_with)))
  with check (is_group_member(group_id) and (not private or created_by = auth.uid() or auth.uid() = any(shared_with)));
-- Being shared a private check is no right to remove it.
drop policy if exists "The person who added a private health check can delete it" on health_checks;
create policy "The person who added a private health check can delete it"
  on health_checks for delete
  using (is_group_member(group_id) and (not private or created_by = auth.uid()));

drop trigger if exists trg_health_checks_handle_times on health_checks;
create trigger trg_health_checks_handle_times
  before insert or update on health_checks
  for each row execute function public.handle_times();

alter table health_checks replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'health_checks'
    ) then
    alter publication supabase_realtime add table health_checks;
  end if;
end $$;

-- Who may change what about who sees a check. A device sends whole rows, so a
-- change that isn't the sender's to make is put back, not refused: the rest of
-- the row (a new date) still counts.
create or replace function public.health_checks_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    -- A device's change arrives as an insert that ends in a conflict: then the
    -- row is not new, and the update half below looks at it.
    if me is not null and not exists (select 1 from health_checks where id = new.id) then
      new.created_by := me;
    end if;
  else
    if me is not null then
      new.created_by := old.created_by;
      if me is distinct from old.created_by then
        new.private := old.private;
        new.shared_with := old.shared_with;
        if old.private then
          new.deleted := old.deleted;
        end if;
      end if;
    end if;
    -- Nobody chose to show it to the people of another household.
    if new.group_id is distinct from old.group_id then
      new.shared_with := '{}';
    end if;
  end if;
  -- Shared with other members only, and with nobody by name once everyone sees it.
  if not new.private then
    new.shared_with := '{}';
  elsif cardinality(new.shared_with) > 0 then
    new.shared_with := array(
      select m.user_id from group_members m
      where m.group_id = new.group_id and m.user_id = any(new.shared_with) and m.user_id is distinct from new.created_by
      order by m.user_id
    );
  end if;
  return new;
end;
$$;
revoke execute on function public.health_checks_guard() from public, anon, authenticated;

drop trigger if exists trg_health_checks_guard on health_checks;
create trigger trg_health_checks_guard
  before insert or update on health_checks
  for each row execute function public.health_checks_guard();

-- Someone who leaves a household no longer has its checks shared with them.
create or replace function public.group_members_leave_health_shares()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update health_checks set shared_with = array_remove(shared_with, old.user_id)
    where group_id = old.group_id and old.user_id = any(shared_with);
  return null;
end;
$$;
revoke execute on function public.group_members_leave_health_shares() from public, anon, authenticated;

drop trigger if exists trg_group_members_leave_health_shares on public.group_members;
create trigger trg_group_members_leave_health_shares
  after delete on public.group_members
  for each row execute function public.group_members_leave_health_shares();

-- A private check that moves household with its person takes along its links to
-- contacts that moved too. A contact that stayed behind is let go. (Files
-- follow their document.)
create or replace function public.health_checks_links_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update contact_links l set group_id = new.group_id, updated_at = now()
    where l.entity_type = 'health_check' and l.entity_id = new.id and l.group_id = old.group_id
      and exists (select 1 from contacts c where c.id = l.contact_id and c.group_id = new.group_id);
  return null;
end;
$$;
revoke execute on function public.health_checks_links_follow() from public, anon, authenticated;

drop trigger if exists trg_health_checks_links_follow on health_checks;
create trigger trg_health_checks_links_follow
  after update on health_checks
  for each row when (old.group_id is distinct from new.group_id) execute function public.health_checks_links_follow();

-- A link to a contact shows to who sees the check, and devices fetch only links
-- that changed. So a change to who sees the check counts as one to its links
-- (touch_links_on_privacy_change does this for to-dos and policies).
create or replace function public.health_checks_touch_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update contact_links set updated_at = now()
    where entity_type = 'health_check' and entity_id = new.id and group_id = new.group_id;
  return null;
end;
$$;
revoke execute on function public.health_checks_touch_links() from public, anon, authenticated;

drop trigger if exists trg_health_checks_touch_links on health_checks;
create trigger trg_health_checks_touch_links
  after update on health_checks
  for each row when (
    old.private is distinct from new.private or old.shared_with is distinct from new.shared_with or old.created_by is distinct from new.created_by
  ) execute function public.health_checks_touch_links();

-- ── The reminder ────────────────────────────────────────────────────────────
-- The key of the one open reminder a check should have, or null for none.
create or replace function public.health_reminder_key(c health_checks)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when c.deleted or c.state <> 'active' or not c.remind then null
    when c.booked_on is not null then 'health-reminder:' || c.id || ':visit:' || to_char(c.booked_on, 'YYYY-MM-DD')
    when c.next_due is not null then 'health-reminder:' || c.id || ':book:' || to_char(c.next_due, 'YYYY-MM-DD')
  end;
$$;

-- What the reminder says: "Book: Dentist (Leo)", then "Dentist (Leo), 9:30".
create or replace function public.health_reminder_title(c health_checks)
returns text
language sql
immutable
set search_path = public
as $$
  select case when c.booked_on is null then 'Book: ' else '' end || c.title
    || case when nullif(btrim(c.person_name), '') is not null then ' (' || btrim(c.person_name) || ')' else '' end
    || case when c.booked_on is not null and c.booked_time is not null then ', ' || regexp_replace(c.booked_time, '^0(?=\d)', '') else '' end;
$$;
revoke execute on function public.health_reminder_key(health_checks) from public, anon, authenticated;
revoke execute on function public.health_reminder_title(health_checks) from public, anon, authenticated;

create or replace function public.health_checks_sync_reminder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  key text := health_reminder_key(new);
  key_before text := case when tg_op = 'UPDATE' then health_reminder_key(old) end;
  label text := health_reminder_title(new);
  mine text := 'health-reminder:' || new.id || ':%';
  due date;
  today date := person_day(coalesce(auth.uid(), new.created_by));
  visit_over boolean := tg_op = 'UPDATE' and new.booked_on is null and old.booked_on is not null;
  keep_id uuid;
begin
  -- Finished ones too: household_tasks_health_just_me below settles who sees each.
  if tg_op = 'UPDATE' and (old.private is distinct from new.private or old.created_by is distinct from new.created_by) then
    update household_tasks set updated_at = now()
      where group_id = new.group_id and template_key like mine and not deleted;
  end if;

  if key is null then
    update household_tasks set deleted = true
      where group_id = new.group_id and template_key like mine and not done and not deleted;
    return null;
  end if;

  due := case
    when new.booked_on is not null then new.booked_on
    else greatest(new.next_due - new.remind_days_before, today)
  end;
  -- An early visit that left the date where it was: on the day itself once the
  -- usual reminder day has come, so the reminder isn't back at once.
  if visit_over and old.next_due = new.next_due and old.done_log is distinct from new.done_log and due <= today then
    due := greatest(new.next_due, today);
  end if;

  -- Prefer the to-do already keyed for this date (an undo reopens it).
  select id into keep_id from household_tasks
    where group_id = new.group_id and template_key like mine and not done and not deleted
    order by (template_key = key) desc, updated_at desc
    limit 1;

  if key = key_before then
    -- The same date: a finished or deleted reminder stays that way, and an
    -- open one follows only what changed on the check.
    update household_tasks
      set title = case when health_reminder_title(old) is distinct from label then label else title end,
          due_date = case when new.booked_on is null and old.remind_days_before is distinct from new.remind_days_before then due else due_date end
      where id = keep_id
        and (health_reminder_title(old) is distinct from label
             or (new.booked_on is null and old.remind_days_before is distinct from new.remind_days_before));
    return null;
  end if;

  if keep_id is null then
    -- One already finished for this date stays finished, unless it was for a
    -- visit that is over or called off: the date still needs one.
    if not visit_over and exists (select 1 from household_tasks where group_id = new.group_id and template_key = key and done and not deleted) then
      return null;
    end if;
    insert into household_tasks (group_id, title, due_date, recurrence_days, done, assigned_to, private, template_key, notes, sort_order)
      values (new.group_id, label, due, null, false, case when new.private then new.created_by end, new.private, key, 'From Health.', 0);
  else
    -- One an undo reopened is already on this date: its day stays as it was.
    update household_tasks
      set title = label,
          due_date = case when template_key = key then due_date else due end,
          template_key = key
      where id = keep_id;
    update household_tasks set deleted = true
      where group_id = new.group_id and template_key like mine and not done and not deleted and id <> keep_id;
  end if;
  return null;
end;
$$;
revoke execute on function public.health_checks_sync_reminder() from public, anon, authenticated;

drop trigger if exists trg_health_checks_sync_reminder on health_checks;
create trigger trg_health_checks_sync_reminder
  after insert on health_checks
  for each row execute function public.health_checks_sync_reminder();
-- A check that moves household keeps its reminder: it moves by itself.
drop trigger if exists trg_health_checks_sync_reminder_edit on health_checks;
create trigger trg_health_checks_sync_reminder_edit
  after update on health_checks
  for each row when (old.group_id = new.group_id) execute function public.health_checks_sync_reminder();

-- A private check's reminder is Just me, whatever the app sent.
create or replace function public.household_tasks_health_just_me()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
begin
  if new.template_key is null or new.template_key not like 'health-reminder:%' then
    return new;
  end if;
  select h.private, h.created_by into c from health_checks h
    where h.group_id = new.group_id and h.id::text = split_part(new.template_key, ':', 2);
  if found and c.private then
    new.private := true;
    new.assigned_to := c.created_by;
    new.assignees := array[c.created_by];
  elsif found and tg_op = 'UPDATE' and old.private then
    new.private := false;
  end if;
  return new;
end;
$$;
revoke execute on function public.household_tasks_health_just_me() from public, anon, authenticated;

drop trigger if exists household_tasks_health_just_me on household_tasks;
create trigger household_tasks_health_just_me
  before insert or update on household_tasks
  for each row execute function public.household_tasks_health_just_me();

-- When something that comes round is next due after it was done (core
-- careDonePatch): the first finish in the run-up to the due date is for that
-- date, so it moves to the one after. Any other finish never moves the date
-- back, and never skips one.
create or replace function public.care_done_next(p_every_n integer, p_every_unit text, p_next_due date, p_last_done date, p_done_on date)
returns date
language plpgsql
immutable
set search_path = public
as $$
declare
  n integer := greatest(1, coalesce(p_every_n, 1));
  next_on date := care_next_due(n, p_every_unit, null, p_done_on);
  lead_from date;
begin
  if p_next_due is null or next_on > p_next_due then
    return next_on;
  end if;
  lead_from := case p_every_unit
    when 'day' then p_next_due - n
    when 'week' then p_next_due - n * 7
    when 'year' then (p_next_due - make_interval(years => n))::date
    else (p_next_due - make_interval(months => n))::date
  end;
  if p_done_on >= lead_from and (p_last_done is null or p_last_done < lead_from) then
    return care_next_due(n, p_every_unit, null, p_next_due);
  end if;
  return p_next_due;
end;
$$;
revoke execute on function public.care_done_next(integer, text, date, date, date) from public, anon, authenticated;

-- Ticking the visit logs the check as done; reopening it undoes that.
create or replace function public.household_tasks_health_done()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c health_checks%rowtype;
  done_on date;
  next_on date;
  last_entry jsonb;
  log jsonb;
begin
  if new.template_key is null or new.template_key not like 'health-reminder:%:visit:%' or old.done is not distinct from new.done then
    return null;
  end if;
  select * into c from health_checks where id::text = split_part(new.template_key, ':', 2) and group_id = new.group_id;
  if not found then
    return null;
  end if;

  if new.done then
    -- The check moved on already (Done today on the check itself).
    if c.booked_on is null or to_char(c.booked_on, 'YYYY-MM-DD') <> split_part(new.template_key, ':', 4) then
      return null;
    end if;
    done_on := person_day(new.completed_by, coalesce(new.completed_at, now()));
    next_on := care_done_next(c.every_n, c.every_unit, c.next_due, c.last_done, done_on);
    log := c.done_log || jsonb_build_array(jsonb_build_object(
      'on', to_char(done_on, 'YYYY-MM-DD'),
      'by', new.completed_by,
      'prev_due', to_char(c.next_due, 'YYYY-MM-DD'),
      'prev_done', to_char(c.last_done, 'YYYY-MM-DD'),
      'prev_booked_on', to_char(c.booked_on, 'YYYY-MM-DD'),
      'prev_booked_time', c.booked_time,
      'next_due', to_char(next_on, 'YYYY-MM-DD'),
      'task_id', new.id
    ));
    -- Keep the last 20 (core CARE_LOG_MAX).
    if jsonb_array_length(log) > 20 then
      select coalesce(jsonb_agg(e order by i), '[]'::jsonb) into log
        from jsonb_array_elements(log) with ordinality as t(e, i)
        where i > jsonb_array_length(log) - 20;
    end if;
    update health_checks
      set done_log = log, last_done = greatest(c.last_done, done_on), booked_on = null, booked_time = null,
          next_due = next_on
      where id = c.id;
  else
    last_entry := c.done_log -> -1;
    if last_entry is null or last_entry ->> 'task_id' is distinct from new.id::text then
      return null;
    end if;
    -- The next visit is booked already: this one stays logged.
    if c.booked_on is not null then
      return null;
    end if;
    log := c.done_log - (jsonb_array_length(c.done_log) - 1);
    -- A date set since then is newer than the one this puts back.
    update health_checks
      set done_log = log,
          last_done = nullif(last_entry ->> 'prev_done', '')::date,
          next_due = case when to_char(c.next_due, 'YYYY-MM-DD') is distinct from last_entry ->> 'next_due' then c.next_due
                          else nullif(last_entry ->> 'prev_due', '')::date end,
          booked_on = nullif(last_entry ->> 'prev_booked_on', '')::date,
          booked_time = last_entry ->> 'prev_booked_time'
      where id = c.id;
  end if;
  return null;
end;
$$;
revoke execute on function public.household_tasks_health_done() from public, anon, authenticated;

drop trigger if exists trg_household_tasks_health_done on household_tasks;
create trigger trg_household_tasks_health_done
  after update of done on household_tasks
  for each row execute function public.household_tasks_health_done();

-- ── Files and contacts on a check ───────────────────────────────────────────
-- Same as 20261214030000_cars, plus 'health_check': the item is read as the
-- person asking, so a check they cannot see hides its files and its clinic.
alter table document_links drop constraint if exists document_links_entity_type_check;
alter table document_links add constraint document_links_entity_type_check
  check (entity_type in ('cost_item', 'grocery_session', 'setup_item', 'recipe', 'event', 'household_task', 'insurance_policy', 'place', 'car', 'health_check'));

create or replace function public.document_link_item_place(p_type text, p_id uuid, p_group uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when not is_group_member(p_group) then null
    when g is null then 'missing'
    when g = p_group then 'same'
    else 'other'
  end
  from (
    select case p_type
      when 'household_task' then (select group_id from household_tasks where id = p_id)
      when 'insurance_policy' then (select group_id from insurance_policies where id = p_id)
      when 'event' then (select group_id from events where id = p_id)
      when 'setup_item' then (select group_id from setup_items where id = p_id)
      when 'cost_item' then (select group_id from cost_items where id = p_id)
      when 'grocery_session' then (select group_id from grocery_sessions where id = p_id)
      when 'recipe' then (select group_id from recipes where id = p_id)
      when 'place' then (select group_id from places where id = p_id)
      when 'car' then (select group_id from cars where id = p_id)
      when 'health_check' then (select group_id from health_checks where id = p_id)
    end as g
  ) item;
$$;
revoke execute on function public.document_link_item_place(text, uuid, uuid) from public, anon;
grant execute on function public.document_link_item_place(text, uuid, uuid) to authenticated, service_role;

drop policy if exists "Group members can manage document links" on document_links;
create policy "Group members can manage document links"
  on document_links for all
  using (
    exists (select 1 from documents d where d.id = document_id)
    and (
      is_group_member(group_id)
      and case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'event' then exists (select 1 from events i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'setup_item' then exists (select 1 from setup_items i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'cost_item' then true
        when 'grocery_session' then true
        when 'recipe' then true
        when 'place' then exists (select 1 from places i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'car' then exists (select 1 from cars i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'health_check' then exists (select 1 from health_checks i where i.id = entity_id and i.group_id = document_links.group_id)
        else false
      end
      or (is_group_member(group_id) and document_link_item_place(entity_type, entity_id, group_id) = 'missing')
    )
  )
  with check (
    is_group_member(group_id)
    and exists (select 1 from documents d where d.id = document_id and d.group_id = document_links.group_id)
    and case document_link_item_place(entity_type, entity_id, group_id)
      when 'missing' then entity_type in ('household_task', 'insurance_policy', 'event', 'setup_item', 'cost_item', 'grocery_session', 'recipe', 'place', 'car', 'health_check')
      when 'same' then case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id)
        when 'event' then exists (select 1 from events i where i.id = entity_id)
        when 'setup_item' then exists (select 1 from setup_items i where i.id = entity_id)
        when 'place' then exists (select 1 from places i where i.id = entity_id)
        when 'car' then exists (select 1 from cars i where i.id = entity_id)
        when 'health_check' then exists (select 1 from health_checks i where i.id = entity_id)
        else true
      end
      else false
    end
  );

alter table contact_links drop constraint if exists contact_links_entity_type_check;
alter table contact_links add constraint contact_links_entity_type_check
  check (entity_type in ('household_task', 'insurance_policy', 'place', 'car', 'health_check'));

create or replace function public.contact_link_place(p_type text, p_id uuid, p_group uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when not is_group_member(p_group) then null
    when g is null then 'missing'
    when g = p_group then 'same'
    else 'other'
  end
  from (
    select case p_type
      when 'contact' then (select group_id from contacts where id = p_id)
      when 'household_task' then (select group_id from household_tasks where id = p_id)
      when 'insurance_policy' then (select group_id from insurance_policies where id = p_id)
      when 'place' then (select group_id from places where id = p_id)
      when 'car' then (select group_id from cars where id = p_id)
      when 'health_check' then (select group_id from health_checks where id = p_id)
    end as g
  ) item;
$$;
revoke execute on function public.contact_link_place(text, uuid, uuid) from public, anon;
grant execute on function public.contact_link_place(text, uuid, uuid) to authenticated, service_role;

drop policy if exists "Group members can manage contact links" on contact_links;
create policy "Group members can manage contact links"
  on contact_links for all
  using (
    is_group_member(group_id)
    and (
      exists (select 1 from contacts c where c.id = contact_id and c.group_id = contact_links.group_id)
      or contact_link_place('contact', contact_id, group_id) = 'missing'
    )
    and (
      case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id and i.group_id = contact_links.group_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id and i.group_id = contact_links.group_id)
        when 'place' then exists (select 1 from places i where i.id = entity_id and i.group_id = contact_links.group_id)
        when 'car' then exists (select 1 from cars i where i.id = entity_id and i.group_id = contact_links.group_id)
        when 'health_check' then exists (select 1 from health_checks i where i.id = entity_id and i.group_id = contact_links.group_id)
        else false
      end
      or contact_link_place(entity_type, entity_id, group_id) = 'missing'
    )
  )
  with check (
    is_group_member(group_id)
    and case contact_link_place('contact', contact_id, group_id)
      when 'missing' then true
      when 'same' then exists (select 1 from contacts c where c.id = contact_id)
      else false
    end
    and case contact_link_place(entity_type, entity_id, group_id)
      when 'missing' then true
      when 'same' then case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id)
        when 'place' then exists (select 1 from places i where i.id = entity_id)
        when 'car' then exists (select 1 from cars i where i.id = entity_id)
        when 'health_check' then exists (select 1 from health_checks i where i.id = entity_id)
        else false
      end
      else false
    end
  );

-- ── Changing household, and a deleted account ───────────────────────────────
-- Same as 20261223141000_pending_uploads, plus health_checks.
create or replace function public.household_table_rules()
returns table (tbl text, moves boolean, counts text, owner text)
language sql
immutable
set search_path = public
as $$
  values
    -- Who is in the old household, and its plan and switches: the new one has its own.
    ('group_members', false, null, null),
    ('group_invitations', false, null, null),
    ('household_invite_links', false, null, null),
    ('group_entitlements', false, null, null),
    ('group_modules', false, null, null),
    ('assistant_settings', false, null, null),
    ('assistant_member_limits', false, null, null),
    -- Counters and sent marks. Moved, they would use up the new household's
    -- allowance, or stop a reminder it has yet to send.
    ('ai_usage', false, null, null),
    ('assistant_usage', false, null, null),
    ('assistant_web_lookups', false, null, null),
    ('bin_night_pushes', false, null, null),
    ('assistant_telegram_codes', false, null, null),
    ('document_upload_holds', false, null, null),
    -- A file a connected app is still sending is not in Documents yet.
    ('pending_uploads', false, null, null),
    -- Secrets the person typed in for a home of their own. Moving them would
    -- let the new household spend on that key or switch that home's devices.
    ('household_ai_keys', false, 'true', null),
    ('assistant_home_assistant', false, 'true', null),
    -- Written by the app, or only there because something else is.
    ('household_files_moved', true, null, null),
    ('device_push_tokens', true, null, null),
    ('push_subscriptions', true, null, null),
    ('assistant_telegram_links', true, null, null),
    ('assistant_reads', true, null, null),
    ('app_feedback', true, null, null),
    ('grocery_aisles', true, null, null),
    ('grocery_item_library', true, null, null),
    ('recipe_staples', true, null, null),
    ('ingredient_aliases', true, null, null),
    ('bin_plans', true, null, null),
    ('contact_links', true, null, null),
    ('asset_links', true, null, null),
    ('place_rent_months', true, null, null),
    ('bank_accounts', true, null, null),
    ('bank_feed_settings', true, null, null),
    ('up_bank_connections', true, null, null),
    ('checklist_templates', true, 'x.template_key is null', null),
    -- One person's rows (the same owners as core privacy.ts).
    ('checklists', true, 'true', 'private_to'),
    ('contacts', true, 'true', 'created_by'),
    ('documents', true, 'true', 'uploaded_by'),
    ('events', true, 'true', 'created_by'),
    ('grocery_items', true, 'true', 'assigned_to'),
    ('household_tasks', true, 'true', 'assigned_to'),
    ('health_checks', true, 'true', 'created_by'),
    ('insurance_policies', true, 'true', 'created_by'),
    ('loyalty_cards', true, 'true', 'created_by'),
    ('setup_items', true, 'true', 'assigned_to'),
    ('assistant_conversations', true, 'exists (select 1 from public.assistant_messages m where m.conversation_id = x.id)', 'owner_id'),
    ('assistant_memories', true, 'true', 'owner_id');
$$;

-- Same as 20261223080000_checklists_follow_todo, plus health_checks.
create or replace function public.delete_just_me_rows()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from checklists where private and private_to = old.id;
  delete from household_tasks where private and assigned_to = old.id;
  delete from grocery_items where private and assigned_to = old.id;
  delete from setup_items where private and assigned_to = old.id;
  delete from events where private and created_by = old.id;
  delete from contacts where private and created_by = old.id;
  delete from insurance_policies where private and created_by = old.id;
  delete from health_checks where private and created_by = old.id;
  delete from loyalty_cards where private and created_by = old.id;
  return old;
end;
$$;
