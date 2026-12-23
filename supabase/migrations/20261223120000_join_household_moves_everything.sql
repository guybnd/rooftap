-- One way into a household, and it never loses anybody's things.
--
-- Accepting an email invitation with "Merge Data" moved four home search
-- tables and deleted the rest of the old household. Joining by invite link
-- used a hand-written list to decide a household was empty, and deleted it
-- when only newer things (contacts, cars, places) were in it. Both dropped the
-- person's push registrations, and accepting an invitation could leave the old
-- household without an owner.
--
-- Now every way in goes through enter_household():
--   * A household the person had alone: its rows move (move_household), or are
--     deleted only when they chose "Start Fresh".
--   * A household others stay in: shared rows stay with them, the person's own
--     "Just me" rows, bank feeds and surprises nobody there can see come along
--     (move_just_me), and the longest-standing member becomes owner when nobody
--     else is.
--   * Whoever leaves, however they leave, what they shared gets another author
--     (household_hands_over), so deleting their account later takes none of it.
--
-- What moves is read from the database catalog: every public table with a
-- group_id. household_table_rules() holds only the exceptions, so a table a
-- later migration adds moves without anyone remembering this file.
-- apps/web/src/lib/household-move.test.ts fails on a stale exception and on a
-- unique rule per household that move_household() doesn't settle.
--
-- Additive and safe ahead of code: one new table no client can reach, new
-- functions, and the same names and arguments for the ones the apps call.

-- 1. Files ------------------------------------------------------------------
-- A stored file's path starts with the household it was uploaded in, and a
-- file can't be renamed from SQL. This says who an older path belongs to now:
-- a whole folder ("<old household>") or one file ("<old household>/...").
-- When that household is deleted the row stays, with nobody in it: the path
-- must never fall back to the household it names, whose members lost it.
create table if not exists public.household_files_moved (
  path text primary key,
  group_id uuid references public.groups(id) on delete set null,
  moved_at timestamptz not null default now()
);
create index if not exists idx_household_files_moved_group on public.household_files_moved(group_id);
alter table public.household_files_moved enable row level security;
-- No policies: only the functions below and the server read it. A row here
-- opens files, so no client may ever write one.
revoke all on public.household_files_moved from anon, authenticated;
grant select, insert, update, delete on public.household_files_moved to service_role;

/** The household a stored file belongs to now, or null for a path that is nobody's. */
create or replace function public.storage_file_household(p_name text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case
    when moved.path is not null then moved.group_id
    when f.folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then f.folder::uuid
  end
  from (select case when split_part(p_name, '/', 1) = 'pdf-extracts' then split_part(p_name, '/', 2) else split_part(p_name, '/', 1) end as folder) f
  left join lateral (
    -- A file's own row says more than its folder's.
    select m.path, m.group_id from household_files_moved m
    where m.path in (p_name, f.folder) order by m.path = p_name desc limit 1
  ) moved on true;
$$;

/** Whether the caller is in the household a stored file belongs to now. */
create or replace function public.in_storage_file_household(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(is_group_member(storage_file_household(p_name)), false);
$$;

-- As before, but a file that moved counts as its new household's.
create or replace function public.storage_file_is_private_to_other(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from documents d
    where d.storage_path = p_name and d.private and d.uploaded_by is distinct from auth.uid()
      and d.group_id = storage_file_household(p_name)
  ) or exists (
    select 1 from cost_documents c join cost_items ci on ci.id = c.cost_item_id
    where p_bucket = 'cost-documents' and c.storage_path = p_name and c.private and c.uploaded_by is distinct from auth.uid()
      and ci.group_id = storage_file_household(p_name)
  );
$$;

-- Reading, replacing and deleting follow the file. Uploading stays as it was:
-- only into the folder of a household you are in.
drop policy if exists "Authenticated users can read documents" on storage.objects;
create policy "Authenticated users can read documents" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.in_storage_file_household(name) and not public.storage_file_is_private_to_other(bucket_id, name));
drop policy if exists "Authenticated users can delete documents" on storage.objects;
create policy "Authenticated users can delete documents" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.in_storage_file_household(name) and not public.storage_file_is_private_to_other(bucket_id, name));
drop policy if exists "Authenticated users can read cost documents" on storage.objects;
create policy "Authenticated users can read cost documents" on storage.objects for select to authenticated
  using (bucket_id = 'cost-documents' and public.in_storage_file_household(name) and not public.storage_file_is_private_to_other(bucket_id, name));
drop policy if exists "Authenticated users can delete cost documents" on storage.objects;
create policy "Authenticated users can delete cost documents" on storage.objects for delete to authenticated
  using (bucket_id = 'cost-documents' and public.in_storage_file_household(name) and not public.storage_file_is_private_to_other(bucket_id, name));
drop policy if exists "Household members can view recipe photos" on storage.objects;
create policy "Household members can view recipe photos" on storage.objects for select to authenticated
  using (bucket_id = 'recipe-photos' and public.in_storage_file_household(name));
drop policy if exists "Household members can replace recipe photos" on storage.objects;
create policy "Household members can replace recipe photos" on storage.objects for update to authenticated
  using (bucket_id = 'recipe-photos' and public.in_storage_file_household(name));
drop policy if exists "Household members can remove recipe photos" on storage.objects;
create policy "Household members can remove recipe photos" on storage.objects for delete to authenticated
  using (bucket_id = 'recipe-photos' and public.in_storage_file_household(name));

-- 2. What belongs to a household -------------------------------------------
/**
 * The tables that differ from the default. By default a table with a group_id
 * moves with the household, and a live row in it counts as one of its things.
 *   moves   false: the row is about the old household itself and goes with it.
 *   counts  which rows are things a person put in; null when the app writes them.
 *   owner   the column that names whose row it is, in a table that holds rows
 *           for one person only (a "Just me" row, or a private chat).
 */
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
    ('insurance_policies', true, 'true', 'created_by'),
    ('loyalty_cards', true, 'true', 'created_by'),
    ('setup_items', true, 'true', 'assigned_to'),
    ('assistant_conversations', true, 'exists (select 1 from public.assistant_messages m where m.conversation_id = x.id)', 'owner_id'),
    ('assistant_memories', true, 'true', 'owner_id');
$$;

/**
 * Tables whose rows are one person's own words, wishes, devices or accounts.
 * They keep their person, and go when that account goes. In every other table
 * a row someone shared is the household's (household_hands_over).
 */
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
    'app_feedback', 'cook_sessions', 'wishlist_items'
  ];
$$;

/**
 * Every table that holds a household's rows, from the catalog, with its rule.
 * `part_of` is true for rows that hang on another household row (a recipe's
 * ingredients), which are not counted on their own. `has_hidden` is true where
 * a row can be kept from some members (a surprise).
 */
create or replace function public.household_tables()
returns table (tbl text, moves boolean, counts text, owner text, has_private boolean, has_deleted boolean, touch text, part_of boolean, has_hidden boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.relname::text,
    coalesce(r.moves, true),
    case when r.tbl is null then 'true' else r.counts end,
    r.owner,
    exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'private' and not a.attisdropped),
    exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'deleted' and not a.attisdropped),
    -- The other members' devices pull what changed since their last sync.
    case when exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'updated_at' and not a.attisdropped)
      then ', updated_at = now()' else '' end,
    exists (
      select 1 from pg_constraint k
      join pg_attribute pa on pa.attrelid = k.confrelid and pa.attname = 'group_id' and not pa.attisdropped
      where k.conrelid = c.oid and k.contype = 'f' and k.confdeltype = 'c' and k.confrelid <> c.oid
    ),
    exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'hidden_from' and not a.attisdropped)
  from pg_class c
  join pg_attribute g on g.attrelid = c.oid and g.attname = 'group_id' and not g.attisdropped
  left join household_table_rules() r on r.tbl = c.relname
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition
  order by c.relname;
$$;

/**
 * How many things people put in a household. Deleted rows and rows the app
 * writes don't count; its filled-in address or lease is one thing.
 */
create or replace function public.household_things(p_group_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t record;
  n bigint;
  total bigint := 0;
begin
  for t in select * from household_tables() h where h.counts is not null and not h.part_of loop
    execute format('select count(*) from public.%I x where x.group_id = $1 and (%s)%s', t.tbl, t.counts,
      case when t.has_deleted then ' and not x.deleted' else '' end)
      into n using p_group_id;
    total := total + n;
  end loop;
  select total + count(*) into total from groups g
  where g.id = p_group_id
    and coalesce(nullif(btrim(g.home_address), ''), g.home_move_in_date::text, g.lease_end_date::text, g.lease_notice_days::text, g.chosen_apartment_id::text) is not null;
  return total;
end;
$$;

create or replace function public.household_has_things(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select household_things(p_group_id) > 0;
$$;

-- 3. Moving -----------------------------------------------------------------
/**
 * Registers browser pushes with a household. An address saved before
 * push_subscriptions_public_address can break that rule, and then no change to
 * its row is accepted: it stays where it is, so it never stops a move.
 */
create or replace function public.household_takes_push(p_rows uuid[], p_to uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  row_id uuid;
begin
  foreach row_id in array coalesce(p_rows, '{}') loop
    begin
      update push_subscriptions set group_id = p_to where id = row_id and group_id <> p_to;
    exception when check_violation then
      null;
    end;
  end loop;
end;
$$;

/** Registers a person's devices with a household. */
create or replace function public.household_takes_devices(p_user uuid, p_to uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update device_push_tokens set group_id = p_to where user_id = p_user and group_id <> p_to;
  perform household_takes_push(array(select s.id from push_subscriptions s where s.user_id = p_user and s.group_id <> p_to), p_to);
end;
$$;

/** Points everything that names one row at another, before the first one goes. */
create or replace function public.household_repoint(p_table text, p_old uuid, p_new uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  fk record;
begin
  for fk in
    select k.conrelid::regclass::text as child, a.attname as col
    from pg_constraint k
    join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
    where k.contype = 'f' and k.confrelid = format('public.%I', p_table)::regclass and array_length(k.conkey, 1) = 1
  loop
    begin
      execute format('update %s set %I = $1 where %I = $2', fk.child, fk.col, fk.col) using p_new, p_old;
    exception when unique_violation then
      null; -- The kept row has its own (one bank rule per cost line): that one stands.
    end;
  end loop;
  -- Links that name a row without a foreign key.
  update document_links set entity_id = p_new where entity_id = p_old;
  update asset_links set entity_id = p_new, updated_at = now() where entity_id = p_old;
  if p_table = 'cost_items' then
    update checklist_task_items set linked_cost_item_id = p_new where linked_cost_item_id = p_old;
  end if;
end;
$$;

/**
 * The currency a household's amounts are in, when the other household shows
 * another one; else null. A policy with no currency of its own means its
 * household's, so it takes this along instead of changing currency.
 */
create or replace function public.household_currency_to_keep(p_from uuid, p_to uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(insurance_household_currency(p_from), coalesce(insurance_household_currency(p_to), ''));
$$;

/** Who a surprise is kept from once it is in a household with these people too. A row kept from nobody stays that way. */
create or replace function public.household_keeps_secret(p_hidden uuid[], p_people uuid[])
returns uuid[]
language sql
immutable
set search_path = public
as $$
  select case when cardinality(p_hidden) > 0 then array(select distinct unnest(p_hidden || p_people)) else p_hidden end;
$$;

/**
 * Moves everything in a household that only p_user is in to another one. Where
 * the new household may hold one of something and has it, the two are put
 * together, or both are kept; what they already had there stands.
 */
create or replace function public.move_household(p_user uuid, p_from uuid, p_to uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  t record;
  old_name text;
  old_currency text := household_currency_to_keep(p_from, p_to);
  joining uuid[] := array(select m.user_id from group_members m where m.group_id = p_to and m.user_id <> p_user);
  left_behind bigint;
begin
  if p_from = p_to then return; end if;
  if exists (select 1 from group_members m where m.group_id = p_from and m.user_id <> p_user) then
    raise exception 'Other people are still in that household' using errcode = '42501';
  end if;
  select name into old_name from groups where id = p_from;

  -- Nobody can see a "Just me" row with nobody named on it. In a household of
  -- one it can only be this person's. (A list takes its name from its to-do.)
  for t in select * from household_tables() h where h.owner is not null and h.has_private loop
    execute format('update public.%I set %I = $1 where group_id = $2 and private and %I is null', t.tbl, t.owner, t.owner)
      using p_user, p_from;
  end loop;

  -- What was said to the Assistant alone at home isn't for the new household
  -- to read, and there is one shared chat per household: it becomes the
  -- person's own chat. A Telegram link that used it keeps using it.
  delete from assistant_conversations c
  where c.group_id = p_from and c.kind = 'household'
    and not exists (select 1 from assistant_messages m where m.conversation_id = c.id);
  update assistant_telegram_links l set conversation_id = c.id
  from assistant_conversations c
  where l.user_id = p_user and l.group_id = p_from and l.conversation_id is null
    and c.group_id = p_from and c.kind = 'household' and c.helper is null and not c.deleted;
  update assistant_conversations
  set kind = 'chat', owner_id = p_user, helper = null,
      title = case when helper is null then left(coalesce(nullif(btrim(old_name), ''), 'Household'), 60) else title end
  where group_id = p_from and kind = 'household';

  -- Bank payments were shared with a household of one. The person chooses again.
  update up_bank_connections set share_mode = 'none', shared = false where group_id = p_from;
  update bank_feed_settings set share_mode = 'none' where group_id = p_from;

  -- Aisles (one per name). Items name their aisle, so the new household's fits.
  delete from grocery_aisles o using grocery_aisles n
  where o.group_id = p_from and n.group_id = p_to and n.name = o.name;

  -- What an item usually costs and how long it keeps (one per name): fill gaps.
  update grocery_item_library n
  set shelf_life_days = coalesce(n.shelf_life_days, o.shelf_life_days),
      typical_price_cents = coalesce(n.typical_price_cents, o.typical_price_cents),
      aisle = coalesce(n.aisle, o.aisle)
  from grocery_item_library o
  where o.group_id = p_from and n.group_id = p_to and n.item_name = o.item_name;
  delete from grocery_item_library o using grocery_item_library n
  where o.group_id = p_from and n.group_id = p_to and n.item_name = o.item_name;

  -- Shops to buy things for the home from (one per name).
  for r in
    select o.id as old_id, n.id as new_id, o.url, o.address
    from setup_stores o join setup_stores n on n.group_id = p_to and n.name = o.name
    where o.group_id = p_from
  loop
    update setup_stores set url = coalesce(url, r.url), address = coalesce(address, r.address) where id = r.new_id;
    perform household_repoint('setup_stores', r.old_id, r.new_id);
    delete from setup_stores where id = r.old_id;
  end loop;

  -- What a day's groceries cost (one line per day): one line with both amounts.
  for r in
    select o.id as old_id, n.id as new_id, o.amount, o.deleted
    from cost_items o
    join cost_items n on n.group_id = p_to and n.start_date = o.start_date and n.category = 'grocery_estimate' and not n.is_estimate
    where o.group_id = p_from and o.category = 'grocery_estimate' and not o.is_estimate
  loop
    -- The app keeps one receipt per line and clears others: file this one beside it.
    if exists (select 1 from cost_documents d where d.cost_item_id = r.new_id and d.doc_type = 'receipt') then
      update cost_documents set doc_type = 'other' where cost_item_id = r.old_id and doc_type = 'receipt';
    end if;
    perform household_repoint('cost_items', r.old_id, r.new_id);
    update cost_items
    set amount = case when deleted then 0 else amount end + case when r.deleted then 0 else r.amount end,
        deleted = deleted and r.deleted
    where id = r.new_id;
    delete from cost_items where id = r.old_id;
  end loop;

  -- Shopping trips (one per day): one trip with both totals. A total that
  -- doesn't come from today's ticked items is written down, so it stays.
  for r in
    select o.*, n.id as new_id, n.receipt_path as new_receipt,
      coalesce(o.override_total_cents, o.receipt_total_cents, o.summed_total_cents) as total
    from grocery_sessions o join grocery_sessions n on n.group_id = p_to and n.session_date = o.session_date
    where o.group_id = p_from
  loop
    update grocery_sessions n
    set summed_total_cents = n.summed_total_cents + r.summed_total_cents,
        override_total_cents = case
          when coalesce(n.override_total_cents, n.receipt_total_cents, r.override_total_cents, r.receipt_total_cents) is not null
            or (n.closed_at is null) <> (r.closed_at is null)
          then coalesce(n.override_total_cents, n.receipt_total_cents, n.summed_total_cents) + r.total end,
        retailer = coalesce(n.retailer, r.retailer),
        receipt_name = case when n.receipt_path is null then r.receipt_name else n.receipt_name end,
        receipt_path = coalesce(n.receipt_path, r.receipt_path),
        tracking = case when 'on' in (n.tracking, r.tracking) then 'on' else n.tracking end,
        closed_at = case when n.closed_at is null or r.closed_at is null then null else greatest(n.closed_at, r.closed_at) end,
        cost_item_id = coalesce(n.cost_item_id, r.cost_item_id),
        updated_at = now()
    where n.id = r.new_id;
    -- Two receipts: the second one is kept with the day's cost line.
    insert into cost_documents (cost_item_id, storage_path, filename, doc_type, uploaded_by)
    select n.cost_item_id, r.receipt_path, coalesce(r.receipt_name, 'receipt'), 'other', p_user
    from grocery_sessions n
    where n.id = r.new_id and n.cost_item_id is not null and r.receipt_path is not null and r.new_receipt is not null
      and not exists (select 1 from cost_documents d where d.cost_item_id = n.cost_item_id and d.storage_path = r.receipt_path);
    perform household_repoint('grocery_sessions', r.id, r.new_id);
    delete from grocery_sessions where id = r.id;
  end loop;

  -- The line a bank payee files into (one per payee): both lines stay, and new
  -- payments go to the one the new household had.
  update cost_items o set bank_payee_key = null
  where o.group_id = p_from and o.bank_payee_key is not null and not o.deleted
    and exists (select 1 from cost_items n where n.group_id = p_to and n.bank_payee_key = o.bank_payee_key and not n.deleted);

  -- Document folders with the same name in the same place become one, from the
  -- top down: a folder's subfolders are compared once their parents are one.
  loop
    select o.id as old_id, n.id as new_id into r
    from document_folders o
    join document_folders n on n.group_id = p_to and lower(btrim(n.name)) = lower(btrim(o.name)) and n.parent_id is not distinct from o.parent_id
    where o.group_id = p_from
    order by n.created_at, n.id
    limit 1;
    exit when not found;
    perform household_repoint('document_folders', r.old_id, r.new_id);
    delete from document_folders where id = r.old_id;
  end loop;

  -- Answers a household gives once. No unique rule holds these, but two would
  -- contradict each other, so the new household's stands and the moved row
  -- arrives as deleted (kept in the database, like any deleted row).
  update recipe_staples o set deleted = true
  where o.group_id = p_from and not o.deleted
    and exists (select 1 from recipe_staples n where n.group_id = p_to and not n.deleted and lower(btrim(n.name)) = lower(btrim(o.name)));
  update ingredient_aliases o set deleted = true
  where o.group_id = p_from and not o.deleted
    and exists (select 1 from ingredient_aliases n where n.group_id = p_to and not n.deleted and lower(btrim(n.alias)) = lower(btrim(o.alias)));
  -- Bin nights belong to an address.
  if exists (select 1 from bin_streams where group_id = p_to and not deleted)
    or exists (select 1 from bin_plans where group_id = p_to and not deleted) then
    update bin_plans set deleted = true where group_id = p_from and not deleted;
    update bin_streams set deleted = true where group_id = p_from and not deleted;
    update bin_changes set deleted = true where group_id = p_from and not deleted;
  end if;
  -- The starter checklists each household gets, when nobody changed them.
  update checklist_templates o set deleted = true
  where o.group_id = p_from and not o.deleted and o.template_key is not null
    and exists (
      select 1 from checklist_templates n
      where n.group_id = p_to and not n.deleted and n.template_key = o.template_key and n.title = o.title
        and (select array_agg(i.label order by i.label) from checklist_template_items i where i.template_id = n.id and not i.deleted)
          is not distinct from
            (select array_agg(i.label order by i.label) from checklist_template_items i where i.template_id = o.id and not i.deleted)
    );

  -- What is left after this is an address the push rule refuses: it goes with
  -- the household.
  perform household_takes_push(array(select s.id from push_subscriptions s where s.group_id = p_from), p_to);
  delete from push_subscriptions where group_id = p_from;

  -- In the same update as the move, which is no edit of the policy. A cost line
  -- keeps its number, so the policy counts for that number too.
  update insurance_policies set group_id = p_to, currency = coalesce(currency, old_currency),
    costs_cents = case when currency is null and old_currency is not null and cost_item_id is not null then premium_cents else costs_cents end
  where group_id = p_from;

  -- A surprise names who it is kept from, and nobody chose to show it to the
  -- people in the new household: it is kept from them too, until its owner says
  -- otherwise. That goes for one someone who left was keeping as well.
  for t in select * from household_tables() h where h.moves loop
    execute format('update public.%I set group_id = $1%s%s where group_id = $2', t.tbl,
      case when t.has_hidden then ', hidden_from = household_keeps_secret(hidden_from, $3)' else '' end, t.touch) using p_to, p_from, joining;
  end loop;

  -- The home's own details fill what the new one left empty. An address comes
  -- whole, with its map point and the home search listing it was. The currency
  -- is never filled: empty means the region's, and every amount there is in it.
  update groups n
  set home_address = case when own.address then n.home_address else o.home_address end,
      home_lat = case when own.address then n.home_lat else o.home_lat end,
      home_lng = case when own.address then n.home_lng else o.home_lng end,
      chosen_apartment_id = case when own.address then n.chosen_apartment_id else coalesce(n.chosen_apartment_id, o.chosen_apartment_id) end,
      home_move_in_date = coalesce(n.home_move_in_date, o.home_move_in_date),
      lease_end_date = coalesce(n.lease_end_date, o.lease_end_date),
      lease_notice_days = coalesce(n.lease_notice_days, o.lease_notice_days)
  from groups o, lateral (select nullif(btrim((select home_address from groups where id = p_to)), '') is not null as address) own
  where n.id = p_to and o.id = p_from;

  insert into household_files_moved (path, group_id) values (p_from::text, p_to)
  on conflict (path) do update set group_id = excluded.group_id, moved_at = now();

  -- The household is deleted next, and its rows with it. If a trigger kept one
  -- back, stop here: nothing has been lost yet.
  for t in select * from household_tables() h where h.moves loop
    execute format('select count(*) from public.%I where group_id = $1', t.tbl) into left_behind using p_from;
    if left_behind > 0 then
      raise exception 'move_household: % rows of % did not move', left_behind, t.tbl;
    end if;
  end loop;
end;
$$;

/** Whether a row in this household names a stored file. */
create or replace function public.household_names_file(p_group uuid, p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from documents where group_id = p_group and storage_path = p_path)
    or exists (
      select 1 from cost_documents c join cost_items i on i.id = c.cost_item_id
      where i.group_id = p_group and c.storage_path = p_path
        -- The older copy of a "Just me" receipt is the same person's.
        and not (c.private and exists (select 1 from documents d where d.storage_path = p_path and d.private and d.uploaded_by = c.uploaded_by))
    )
    or exists (select 1 from grocery_sessions where group_id = p_group and receipt_path = p_path)
    or exists (select 1 from recipes where group_id = p_group and photo_path = p_path)
    or exists (select 1 from assistant_messages where group_id = p_group and p_path = any(photos));
$$;

/** Which household rows name another household row, and what a delete of that one does ('c' cascade, 'n' set null). */
create or replace function public.household_links()
returns table (child text, col text, parent text, rule text)
language sql
stable
security definer
set search_path = public
as $$
  select c.relname::text, a.attname::text, p.relname::text, k.confdeltype::text
  from pg_constraint k
  join pg_class c on c.oid = k.conrelid
  join pg_class p on p.oid = k.confrelid
  join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
  join household_tables() hc on hc.tbl = c.relname and c.relnamespace = 'public'::regnamespace
  join household_tables() hp on hp.tbl = p.relname and p.relnamespace = 'public'::regnamespace
  where k.contype = 'f' and array_length(k.conkey, 1) = 1 and k.confdeltype in ('c', 'n')
  order by c.relname, a.attname;
$$;

/**
 * Takes the rows only p_user can see out of a household that others stay in,
 * or that p_user was removed from. Left behind, nobody could open them.
 * Shared rows stay.
 */
create or replace function public.move_just_me(p_user uuid, p_from uuid, p_to uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  fk record;
  old_currency text := household_currency_to_keep(p_from, p_to);
  staying uuid[] := array(select m.user_id from group_members m where m.group_id = p_from and m.user_id <> p_user);
  joining uuid[] := array(select m.user_id from group_members m where m.group_id = p_to and m.user_id <> p_user);
  n bigint;
  followed bigint;
  can_hide text[] := array(select h.tbl from household_tables() h where h.has_hidden);
begin
  if p_from = p_to then return; end if;

  -- Their bank feed is theirs alone. It stops being shared until they choose
  -- again, and a payment lets go of the cost line, which stays.
  update up_bank_connections set group_id = p_to, share_mode = 'none', shared = false where user_id = p_user and group_id = p_from;
  update bank_feed_settings set group_id = p_to, share_mode = 'none' where user_id = p_user and group_id = p_from;
  update bank_accounts set group_id = p_to where user_id = p_user and group_id = p_from;
  update bank_transactions set group_id = p_to, cost_item_id = null, link_kind = null where user_id = p_user and group_id = p_from;

  -- A private policy has a cost line only when it took one the household
  -- already had. That line is everyone's, so it stays and the policy lets go.
  update insurance_policies set cost_item_id = null, cost_item_adopted = false, group_id = p_to, currency = coalesce(currency, old_currency)
  where group_id = p_from and private and created_by = p_user;

  -- A list and its to-do may move in either order: checklist_follows_todo()
  -- finds the to-do in the new household and copies it, or finds none there yet
  -- and leaves who the list is for as it was.
  for t in select * from household_tables() h where h.owner is not null loop
    execute format('update public.%I set group_id = $1%s where group_id = $2 and %s%I = $3',
      t.tbl, t.touch, case when t.has_private then 'private and ' else '' end, t.owner)
      using p_to, p_from, p_user;
  end loop;

  -- A surprise of theirs that is kept from everyone who stays. Only they could
  -- see it, so it is kept from the people in the new household too.
  for t in select * from household_tables() h where h.has_hidden loop
    execute format('update public.%I set group_id = $1, hidden_from = household_keeps_secret(hidden_from, $5)%s
      where group_id = $2 and created_by = $3 and cardinality(hidden_from) > 0 and hidden_from @> $4', t.tbl, t.touch)
      using p_to, p_from, p_user, staying, joining;
  end loop;

  -- What hangs on a moved row follows it (comments, links, a chat's messages),
  -- and what hangs on that, until nothing more does.
  loop
    followed := 0;
    for fk in select * from household_links() l where l.rule = 'c' loop
      execute format('update public.%I x set group_id = $1%s from public.%I y where x.%I = y.id and x.group_id = $2 and y.group_id = $1', fk.child,
        case when fk.child = any(can_hide) then ', hidden_from = household_keeps_secret(x.hidden_from, $3)' else '' end, fk.parent, fk.col)
        using p_to, p_from, joining;
      get diagnostics n = row_count;
      followed := followed + n;
    end loop;
    exit when followed = 0;
  end loop;
  -- What only points across is let go: a shared folder stays with its household.
  for fk in select * from household_links() l where l.rule = 'n' loop
    execute format('update public.%I x set %I = null from public.%I y where x.%I = y.id and ((x.group_id = $1 and y.group_id = $2) or (x.group_id = $2 and y.group_id = $1))', fk.child, fk.col, fk.parent, fk.col)
      using p_to, p_from;
  end loop;

  -- The same for columns with no foreign key. The name of who a to-do waits on stays.
  update household_tasks x set waiting_on_name = coalesce(x.waiting_on_name, c.name), waiting_on_contact_id = null
  from contacts c where c.id = x.waiting_on_contact_id and x.group_id = p_to and c.group_id = p_from;
  update insurance_policies x set waiting_on_name = coalesce(x.waiting_on_name, c.name), waiting_on_contact_id = null
  from contacts c where c.id = x.waiting_on_contact_id and x.group_id = p_to and c.group_id = p_from;
  update household_tasks x set linked_checklist_id = null
  from checklists c where c.id = x.linked_checklist_id and ((x.group_id = p_to and c.group_id = p_from) or (x.group_id = p_from and c.group_id = p_to));
  -- A cost that a ticked item made is a shared line and stays.
  update checklist_task_items x set linked_cost_item_id = null
  from cost_items c where c.id = x.linked_cost_item_id and x.group_id = p_to and c.group_id = p_from;
  update contact_links l set group_id = p_to, updated_at = now()
  from contacts c
  where l.group_id = p_from and c.id = l.contact_id and c.group_id = p_to
    and (exists (select 1 from household_tasks i where i.id = l.entity_id and i.group_id = p_to)
      or exists (select 1 from insurance_policies i where i.id = l.entity_id and i.group_id = p_to));

  update assistant_telegram_links set group_id = p_to, updated_at = now() where user_id = p_user and group_id = p_from;

  -- Their files. A member can write any path on a row of their own, so a file
  -- that a row in the old household still names stays there.
  insert into household_files_moved (path, group_id)
  select distinct f.path, p_to
  from (
    select d.storage_path as path from documents d where d.group_id = p_to and d.private and d.uploaded_by = p_user
    union
    select unnest(m.photos) from assistant_messages m
    join assistant_conversations c on c.id = m.conversation_id
    where c.group_id = p_to and c.owner_id = p_user
  ) f
  where storage_file_household(f.path) = p_from and strpos(f.path, '/') > 0 and not household_names_file(p_from, f.path)
  on conflict (path) do update set group_id = excluded.group_id, moved_at = now();
end;
$$;

/**
 * Brings what only p_user can see from households they are no longer in, such
 * as one whose owner removed them, to the one they are in now.
 */
create or replace function public.household_collects_own(p_user uuid, p_to uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  homes uuid[] := '{}';
  found_in uuid[];
  home uuid;
begin
  for t in
    select h.tbl, format('%s%I', case when h.has_private then 'x.private and x.' else 'x.' end, h.owner) as mine from household_tables() h where h.owner is not null
    union all
    select h.tbl, 'cardinality(x.hidden_from) > 0 and x.created_by' from household_tables() h where h.has_hidden
  loop
    execute format('select array_agg(distinct x.group_id) from public.%I x where %s = $1
      and not exists (select 1 from group_members m where m.group_id = x.group_id and m.user_id = $1)', t.tbl, t.mine)
      into found_in using p_user;
    homes := homes || coalesce(found_in, '{}');
  end loop;
  for home in select distinct unnest(homes) loop
    perform move_just_me(p_user, home, p_to);
  end loop;
end;
$$;

/** Where a person is named as the author of a household's rows, in a column that would delete them with the account. */
create or replace function public.household_authors()
returns table (tbl text, author text, owner text, has_private boolean)
language sql
stable
security definer
set search_path = public
as $$
  select h.tbl, a.attname::text, coalesce(h.owner, a.attname::text), h.has_private
  from household_tables() h
  join pg_constraint k on k.conrelid = format('public.%I', h.tbl)::regclass and k.contype = 'f' and k.confrelid = 'auth.users'::regclass
    and k.confdeltype not in ('n', 'd') and array_length(k.conkey, 1) = 1
  join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
  where h.moves and h.tbl <> all(household_personal_tables());
$$;

/**
 * What p_user shared in a household they left is the household's: the member
 * who looks after it is named as the author, so the rows outlive the account.
 * The person's own "Just me" rows stay theirs.
 */
create or replace function public.household_hands_over(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  heir uuid;
begin
  select m.user_id into heir from group_members m
  where m.group_id = p_group and m.user_id <> p_user
  order by (m.role = 'owner') desc, m.joined_at, m.user_id limit 1;
  if heir is null then return; end if;

  for t in select * from household_authors() loop
    if t.has_private then
      -- Someone else's "Just me" row that p_user made is that person's.
      execute format('update public.%1$I set %2$I = case when private then %3$I else $3 end
        where group_id = $1 and %2$I = $2 and (not private or %3$I <> $2)', t.tbl, t.author, t.owner)
        using p_group, p_user, heir;
    else
      execute format('update public.%1$I set %2$I = $3 where group_id = $1 and %2$I = $2', t.tbl, t.author) using p_group, p_user, heir;
    end if;
  end loop;
  update cost_documents d set uploaded_by = heir
  from cost_items i
  where i.id = d.cost_item_id and i.group_id = p_group and d.uploaded_by = p_user and not d.private;
  update groups set created_by = heir where id = p_group and created_by = p_user;
end;
$$;

/** The same for rows whose author left before this rule: of one person, or of everyone. */
create or replace function public.household_hands_over_left(p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  gone record;
begin
  for t in
    select format('select x.group_id, x.%I as author from public.%I x', a.author, a.tbl) as rows from household_authors() a
    union all
    select 'select i.group_id, d.uploaded_by from cost_documents d join cost_items i on i.id = d.cost_item_id'
  loop
    for gone in execute format('select distinct r.group_id, r.author from (%s) r(group_id, author)
      where ($1 is null or r.author = $1) and r.author is not null
        and not exists (select 1 from group_members m where m.group_id = r.group_id and m.user_id = r.author)', t.rows) using p_user
    loop
      perform household_hands_over(gone.group_id, gone.author);
    end loop;
  end loop;
end;
$$;

/**
 * The one way a person changes household. p_keep false deletes what they had
 * in a household of their own ("Start Fresh"); nothing else ever does.
 */
create or replace function public.enter_household(p_user uuid, p_to uuid, p_keep boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  mine record;
begin
  -- One at a time: two people leaving the same household at once must not both
  -- think the other stays, and nothing may be added while rows move.
  perform 1 from groups g
  where g.id = p_to or g.id in (select m.group_id from group_members m where m.user_id = p_user)
  order by g.id for update;

  -- Someone already in it keeps their role.
  insert into group_members (group_id, user_id, role) values (p_to, p_user, 'member')
  on conflict (group_id, user_id) do nothing;
  -- Before the old household goes, and its rows with it. member_devices_follow
  -- did both for a new member, not for someone who was in it already.
  perform household_takes_devices(p_user, p_to);
  perform household_collects_own(p_user, p_to);

  for mine in select m.group_id from group_members m where m.user_id = p_user and m.group_id <> p_to order by m.joined_at loop
    if exists (select 1 from group_members m where m.group_id = mine.group_id and m.user_id <> p_user) then
      perform move_just_me(p_user, mine.group_id, p_to);
      perform leave_shared_household(p_user, mine.group_id);
    else
      if p_keep then
        perform move_household(p_user, mine.group_id, p_to);
      end if;
      delete from groups where id = mine.group_id;
    end if;
  end loop;
end;
$$;

-- 4. The ways in --------------------------------------------------------------
create or replace function public.accept_household_invitation(p_invitation uuid, p_keep boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid;
begin
  select i.group_id into target from group_invitations i
  where i.id = p_invitation and i.invited_user_id = auth.uid() and i.status = 'pending'
  for update;
  if not found then
    raise exception 'Invalid or already resolved invitation';
  end if;
  perform enter_household(auth.uid(), target, p_keep);
  update group_invitations set status = 'accepted', resolved_at = now() where id = p_invitation;
end;
$$;

create or replace function public.accept_invitation_merge(invitation_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  select accept_household_invitation(invitation_id, true);
$$;

create or replace function public.accept_invitation_abandon(invitation_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  select accept_household_invitation(invitation_id, false);
$$;

/**
 * Joins the link's household. Returns 'joined', 'already_member', or 'invited'
 * when the caller has things in a household of their own: then nothing changes
 * and they choose in Settings. Raises invite_not_found or invite_expired.
 */
create or replace function public.join_household_by_invite(p_token text)
returns text
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  link record;
  inviter uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;

  select * into link from household_invite_links l where l.token = p_token for update;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  if link.expires_at <= now() then
    raise exception 'invite_expired' using errcode = 'P0001';
  end if;

  if exists (select 1 from group_members m where m.group_id = link.group_id and m.user_id = auth.uid()) then
    return 'already_member';
  end if;

  if exists (
    select 1 from group_members mine
    where mine.user_id = auth.uid()
      and not exists (select 1 from group_members m where m.group_id = mine.group_id and m.user_id <> auth.uid())
      and household_has_things(mine.group_id)
  ) then
    inviter := coalesce(
      (select m.user_id from group_members m where m.group_id = link.group_id and m.user_id = link.created_by),
      (select m.user_id from group_members m where m.group_id = link.group_id and m.role = 'owner' order by m.joined_at limit 1)
    );
    insert into group_invitations (group_id, invited_by, invited_user_id)
    values (link.group_id, inviter, auth.uid())
    on conflict (group_id, invited_user_id) where status = 'pending' do nothing;
    return 'invited';
  end if;

  -- Nothing that counts, so nobody is asked; whatever is there still moves.
  perform enter_household(auth.uid(), link.group_id, true);

  update household_invite_links set joined = joined + 1 where group_id = link.group_id;
  return 'joined';
end;
$$;

/**
 * What the caller leaves when they accept an invitation, for the dialog that
 * asks: their household's name, whether others stay in it, how many things
 * are in it, and whether the household that invited them shows another
 * currency. No row for someone with no household.
 */
create or replace function public.household_move_plan(p_invitation uuid default null)
returns table (household text, shared boolean, things integer, other_currency boolean)
language sql
stable
security definer
set search_path = public
as $$
  select g.name,
    exists (select 1 from group_members o where o.group_id = g.id and o.user_id <> auth.uid()),
    household_things(g.id),
    exists (
      select 1 from group_invitations i join groups n on n.id = i.group_id
      where i.id = p_invitation and i.invited_user_id = auth.uid() and i.status = 'pending'
        and coalesce(insurance_household_currency(n.id), n.region) <> coalesce(insurance_household_currency(g.id), g.region)
    )
  from group_members m join groups g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by m.joined_at desc
  limit 1;
$$;

-- 5. Rules that hold for every path ---------------------------------------------
/**
 * Notifications belong to a person: their devices register with the household
 * they last joined. So do the rows only they can see in one they are no
 * longer in.
 */
create or replace function public.member_devices_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform household_takes_devices(new.user_id, new.group_id);
  perform household_collects_own(new.user_id, new.group_id);
  return null;
end;
$$;

drop trigger if exists group_members_devices_follow on public.group_members;
create trigger group_members_devices_follow
  after insert on public.group_members
  for each row execute function public.member_devices_follow();

/** A household with people in it always has an owner: the one who has been in it longest. */
create or replace function public.household_keeps_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role = 'owner' and not exists (select 1 from group_members m where m.group_id = old.group_id and m.role = 'owner') then
    update group_members set role = 'owner'
    where group_id = old.group_id
      and user_id = (select m.user_id from group_members m where m.group_id = old.group_id order by m.joined_at, m.user_id limit 1);
  end if;
  return null;
end;
$$;

drop trigger if exists group_members_keep_owner on public.group_members;
create trigger group_members_keep_owner
  after delete on public.group_members
  for each row execute function public.household_keeps_owner();

/**
 * Whoever leaves or is removed, what they shared stays the household's, and
 * what only they can see goes to the household they are still in, if any (the
 * one they joined last). Not when the household itself is being deleted: its
 * rows go with it.
 */
create or replace function public.member_rows_stay()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  home uuid;
begin
  perform household_hands_over(old.group_id, old.user_id);
  if not exists (select 1 from groups g where g.id = old.group_id) then return null; end if;
  select m.group_id into home from group_members m
  where m.user_id = old.user_id
  order by m.joined_at desc, m.group_id limit 1;
  if home is not null then
    begin
      perform household_collects_own(old.user_id, home);
    exception when others then
      -- An old row that a newer rule refuses stays where it is. It never keeps
      -- someone in a household.
      raise warning 'household_collects_own: %', sqlerrm;
    end;
  end if;
  return null;
end;
$$;

drop trigger if exists group_members_rows_stay on public.group_members;
create trigger group_members_rows_stay
  after delete on public.group_members
  for each row execute function public.member_rows_stay();

/**
 * A row's author is never the app's to change, only the database's when it
 * hands rows over. A device that made its edit before that still sends the old
 * author with it: the edit is saved and the author stays. Without this the
 * edit of a file was refused and lost, and any other row went back to someone
 * who had left, or was refused too once their account was gone.
 * The argument names the author's column.
 */
create or replace function public.household_author_stays()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  col text := tg_argv[0];
  author text;
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'UPDATE' then
    author := to_jsonb(old) ->> col;
  else
    -- An edit saved as an upsert is checked as a new row first. This reads as
    -- the caller, so a row they can't see says nothing.
    execute format('select %I::text from public.%I where id = $1', col, tg_table_name) into author using new.id;
  end if;
  if author is not null and author is distinct from to_jsonb(new) ->> col then
    new := jsonb_populate_record(new, jsonb_build_object(col, author));
  end if;
  return new;
end;
$$;

-- Every table whose rows are handed over. The first letter puts it before the
-- triggers that read the author. Only documents check the author of a new row.
do $$
declare
  t record;
begin
  for t in select * from public.household_authors() loop
    execute format('create or replace trigger a_author_stays before %s of %I on public.%I for each row execute function public.household_author_stays(%L)',
      case when t.tbl = 'documents' then 'insert or update' else 'update' end, t.author, t.tbl, t.author);
  end loop;
end;
$$;

-- What stays refused is naming another uploader on a cost line's file, which
-- the apps never do. The check asked for a signed-in person, who is also there
-- when the database hands files on because that person leaves: now it asks who
-- writes the row.
create or replace function public.file_uploader_stays()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.uploaded_by is distinct from old.uploaded_by then
    if current_user in ('anon', 'authenticated') then
      raise exception 'The person who uploaded a file cannot change' using errcode = '42501';
    end if;
    if old.private then
      return null;
    end if;
  end if;
  return new;
end;
$$;

-- As before, but what the person shared is handed over by the rule above, and
-- also what is left under their name in households they were in earlier.
create or replace function public.prepare_account_deletion(p_user uuid)
returns uuid[]
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted uuid[];
begin
  -- Households nobody else is in.
  select coalesce(array_agg(m.group_id), '{}') into deleted from group_members m
  where m.user_id = p_user
    and not exists (select 1 from group_members o where o.group_id = m.group_id and o.user_id <> p_user);
  delete from groups where id = any(deleted);
  -- The others, all at once: left one by one, their Just me rows would move to
  -- the next one each time. The rules above see to an owner and an author.
  delete from group_members where user_id = p_user;
  perform household_hands_over_left(p_user);

  -- Households they made and left earlier: the oldest owner (else member) takes them on.
  update groups gr set created_by = coalesce(
    (select m.user_id from group_members m where m.group_id = gr.id order by (m.role = 'owner') desc, m.joined_at asc limit 1),
    gr.created_by
  )
  where gr.created_by = p_user;

  -- One they made and nobody is in any more goes with them.
  delete from groups gr
  where gr.created_by = p_user
    and not exists (select 1 from group_members m where m.group_id = gr.id);

  return deleted;
end;
$$;

-- Moving a row to another household is not an edit of it. Run on a move, these
-- three would make a reminder the person had deleted again, move an overdue
-- one to today, or read a premium in the new household's currency as a new price.
drop trigger if exists trg_care_jobs_sync_reminder on public.care_jobs;
create trigger trg_care_jobs_sync_reminder
  after insert on public.care_jobs
  for each row execute function public.care_jobs_sync_reminder();
drop trigger if exists trg_care_jobs_sync_reminder_edit on public.care_jobs;
create trigger trg_care_jobs_sync_reminder_edit
  after update on public.care_jobs
  for each row when (old.group_id = new.group_id) execute function public.care_jobs_sync_reminder();

drop trigger if exists trg_insurance_policies_sync_reminder on public.insurance_policies;
create trigger trg_insurance_policies_sync_reminder
  after insert on public.insurance_policies
  for each row execute function public.insurance_policies_sync_reminder();
drop trigger if exists trg_insurance_policies_sync_reminder_edit on public.insurance_policies;
create trigger trg_insurance_policies_sync_reminder_edit
  after update on public.insurance_policies
  for each row when (old.group_id = new.group_id) execute function public.insurance_policies_sync_reminder();

drop trigger if exists trg_insurance_policies_sync_cost on public.insurance_policies;
create trigger trg_insurance_policies_sync_cost
  before insert on public.insurance_policies
  for each row execute function public.insurance_policies_sync_cost();
drop trigger if exists trg_insurance_policies_sync_cost_edit on public.insurance_policies;
create trigger trg_insurance_policies_sync_cost_edit
  before update on public.insurance_policies
  for each row when (old.group_id = new.group_id) execute function public.insurance_policies_sync_cost();

-- Grants ----------------------------------------------------------------------
revoke all on function public.storage_file_household(text) from public, anon, authenticated;
revoke all on function public.in_storage_file_household(text) from public, anon;
revoke all on function public.household_table_rules() from public, anon, authenticated;
revoke all on function public.household_tables() from public, anon, authenticated;
revoke all on function public.household_personal_tables() from public, anon, authenticated;
revoke all on function public.household_links() from public, anon, authenticated;
revoke all on function public.household_authors() from public, anon, authenticated;
revoke all on function public.household_hands_over(uuid, uuid) from public, anon, authenticated;
revoke all on function public.household_hands_over_left(uuid) from public, anon, authenticated;
revoke all on function public.household_collects_own(uuid, uuid) from public, anon, authenticated;
revoke all on function public.household_currency_to_keep(uuid, uuid) from public, anon, authenticated;
revoke all on function public.member_rows_stay() from public, anon, authenticated;
revoke all on function public.household_keeps_secret(uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.household_author_stays() from public, anon, authenticated;
revoke all on function public.household_things(uuid) from public, anon, authenticated;
revoke all on function public.household_has_things(uuid) from public, anon, authenticated;
revoke all on function public.household_takes_push(uuid[], uuid) from public, anon, authenticated;
revoke all on function public.household_takes_devices(uuid, uuid) from public, anon, authenticated;
revoke all on function public.household_repoint(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.move_household(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.household_names_file(uuid, text) from public, anon, authenticated;
revoke all on function public.move_just_me(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.enter_household(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.accept_household_invitation(uuid, boolean) from public, anon, authenticated;
revoke all on function public.household_move_plan(uuid) from public, anon;
revoke all on function public.member_devices_follow() from public, anon, authenticated;
revoke all on function public.household_keeps_owner() from public, anon, authenticated;

grant execute on function public.in_storage_file_household(text) to authenticated, service_role;
grant execute on function public.household_move_plan(uuid) to authenticated;
grant execute on function public.storage_file_household(text) to service_role;
grant execute on function public.household_tables() to service_role;
grant execute on function public.household_has_things(uuid) to service_role;
