-- Health module: workouts, and one total a day for steps and sleep.
--
-- Rows are the person's own: nobody else in the household sees them, and the
-- Assistant has no access. There are no heart rate readings and no routes.
--
-- A workout comes from the person ('hand') or from the phone's health store
-- ('health-connect'). The app makes the id of a workout from the phone from
-- its id there, and the id of a day from its date, so the same one sent twice
-- is one row.
--
-- A deleted row stays as a tombstone, so every device learns that it is gone,
-- and it keeps no numbers (health_activity_wipe). health_disconnect() removes
-- all that came from the phone that way.
--
-- Group-scoped tables with the full Legend-State sync contract. Additive and
-- safe ahead of code: two new tables and two columns that nothing reads until the app knows
-- the server has them (minSchema in the Health manifest).

create table if not exists health_workouts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- What it was, for its picture. A newer app may send a kind an older one doesn't know.
  kind text not null default 'other',
  -- The person's own day, and the moment it began when the phone knows it.
  day date not null,
  started_at timestamptz,
  minutes integer not null default 0 check (minutes between 0 and 2880),
  distance_m integer check (distance_m between 0 and 2000000),
  source text not null default 'hand' check (source in ('hand', 'health-connect')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create table if not exists health_days (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  steps integer check (steps between 0 and 500000),
  -- The night that ended on this day.
  sleep_minutes integer check (sleep_minutes between 0 and 1440),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.health_workouts to authenticated, service_role;
grant select, insert, update, delete on public.health_days to authenticated, service_role;

create index if not exists idx_health_workouts_group_updated_at on health_workouts(group_id, updated_at);
create index if not exists idx_health_workouts_user on health_workouts(user_id);
create index if not exists idx_health_days_group_updated_at on health_days(group_id, updated_at);
create index if not exists idx_health_days_user on health_days(user_id);

alter table health_workouts enable row level security;
alter table health_days enable row level security;

drop policy if exists "People manage their own workouts" on health_workouts;
create policy "People manage their own workouts"
  on health_workouts for all
  using (user_id = auth.uid() and is_group_member(group_id))
  with check (user_id = auth.uid() and is_group_member(group_id));
drop policy if exists "People manage their own daily totals" on health_days;
create policy "People manage their own daily totals"
  on health_days for all
  using (user_id = auth.uid() and is_group_member(group_id))
  with check (user_id = auth.uid() and is_group_member(group_id));

-- A deleted row keeps no numbers.
create or replace function public.health_activity_wipe()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_table_name = 'health_workouts' then
    new.kind := 'other';
    new.started_at := null;
    new.minutes := 0;
    new.distance_m := null;
  else
    new.steps := null;
    new.sleep_minutes := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.health_activity_wipe() from public, anon, authenticated;

drop trigger if exists trg_health_workouts_wipe on health_workouts;
create trigger trg_health_workouts_wipe
  before insert or update on health_workouts
  for each row when (new.deleted) execute function public.health_activity_wipe();
drop trigger if exists trg_health_days_wipe on health_days;
create trigger trg_health_days_wipe
  before insert or update on health_days
  for each row when (new.deleted) execute function public.health_activity_wipe();

drop trigger if exists trg_health_workouts_handle_times on health_workouts;
create trigger trg_health_workouts_handle_times
  before insert or update on health_workouts
  for each row execute function public.handle_times();
drop trigger if exists trg_health_days_handle_times on health_days;
create trigger trg_health_days_handle_times
  before insert or update on health_days
  for each row execute function public.handle_times();

-- What the person chose for their own workouts: whether Health shows them, and
-- how many a week they aim for (null: no goal). health_goal_day is the
-- day they last ticked the goal or put it back by hand, and
-- health_goal_done says which: for the week of that day it wins over the count.
alter table user_settings
  add column if not exists health_activity boolean not null default true,
  add column if not exists health_weekly_goal smallint check (health_weekly_goal between 1 and 14),
  add column if not exists health_goal_day date,
  add column if not exists health_goal_done boolean not null default false;

-- Same as 20261231004600_health, plus the two tables: a person who changes
-- household takes their own rows along.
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
    ('health_workouts', true, 'true', 'user_id'),
    -- One a day: they would swell the count of what a person leaves behind.
    ('health_days', true, null, 'user_id'),
    ('insurance_policies', true, 'true', 'created_by'),
    ('loyalty_cards', true, 'true', 'created_by'),
    ('setup_items', true, 'true', 'assigned_to'),
    ('assistant_conversations', true, 'exists (select 1 from public.assistant_messages m where m.conversation_id = x.id)', 'owner_id'),
    ('assistant_memories', true, 'true', 'owner_id');
$$;

-- One person's own rows: they keep their person when that person leaves a
-- household, and go when the account goes. Nobody else is named as the owner.
create or replace function public.household_personal_tables()
returns text[]
language sql
immutable
set search_path = public
as $$
  select array[
    'apartment_comments', 'household_task_comments', 'insurance_policy_comments',
    'assistant_conversations', 'assistant_memories', 'assistant_reads', 'assistant_telegram_links',
    'bank_accounts', 'bank_feed_settings', 'bank_transactions', 'up_bank_connections',
    'device_push_tokens', 'push_subscriptions',
    'app_feedback', 'cook_sessions', 'wishlist_items',
    'health_workouts', 'health_days'
  ];
$$;
revoke all on function public.household_personal_tables() from public, anon, authenticated;

-- Disconnect: everything that came from the phone, in every household of the
-- person. What they typed in themselves stays.
create or replace function public.health_disconnect()
returns void
language sql
security definer
set search_path = public
as $$
  update health_workouts set deleted = true where user_id = auth.uid() and source <> 'hand' and not deleted;
  update health_days set deleted = true where user_id = auth.uid() and not deleted;
$$;
revoke execute on function public.health_disconnect() from public, anon;
grant execute on function public.health_disconnect() to authenticated;

alter table health_workouts replica identity full;
alter table health_days replica identity full;

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['health_workouts', 'health_days'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table %I', t);
      end if;
    end loop;
  end if;
end $$;
