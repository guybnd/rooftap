-- Insurance lines in Costs follow the policy's renewal day, deleting one turns
-- the policy's switch off, payments from a bank statement keep their date, and
-- a day can hold other grocery costs beside the shopping trip's.
--
-- 1. A yearly policy's line took its due day once, when the line was made. Now
--    it moves when the renewal's month and day change. Payments that have
--    fallen due stay: the line keeps as many as it had.
-- 2. A line deleted in Costs stayed deleted while the policy's switch still
--    said it counted, and the switch could not bring one back. Now the delete
--    turns the switch off, undoing it turns the switch on again when the delete
--    turned it off, and turning the switch on makes a fresh line.
-- 3. A payment from a statement has a date and no time. It was kept at midday
--    UTC, which is the next day in New Zealand. It is kept at 10:00 UTC, on its
--    date from Hawaii to New Zealand in summer.
-- 4. One fixed grocery line per household and day was a rule for every line, so
--    a grocery cost added by hand clashed with the trip's. Now it is a rule for
--    the trip's own lines only (linked_section 'groceries').
-- 5. A second shop on the same day goes on with that day's trip. "Done" turns
--    what was got into Have it, so the cart no longer adds up to the first
--    shop. Its total is kept in `carried_cents` when the trip opens again, and
--    the day's total is this plus the shop under way.
--
-- Additive: one new column (0 for every trip there is, and older apps never
-- read it), function bodies, triggers and a narrower unique index. App code from before it works unchanged: a trip's lines carry
-- linked_section 'groceries' and still clash with each other, and it reads a statement payment's day in UTC or on
-- the device's clock, and both give the same date from the new time.

alter table public.grocery_sessions
  add column if not exists carried_cents integer not null default 0;

comment on column public.grocery_sessions.carried_cents is
  'What the day''s earlier shops came to, in cents. Set when a finished trip opens again.';

create or replace function public.insurance_policies_sync_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  want boolean;
  today date := (now() at time zone 'utc')::date;
  v_cadence text;
  v_amount integer;
  v_old_amount integer;
  foreign_money boolean;
  price_from date;
  line cost_items%rowtype;
  changes jsonb;
  stored_id uuid;
  stored_adopted boolean;
  was_private boolean;
  was_in_costs boolean;
  drop_id uuid;
  own_deleted boolean;
  turned_on boolean;
  due_from date;
  not_before date;
  last_due date;
  paid_by date;
  years_due integer;
begin
  -- A policy that is there already is not new: this insert ends in its
  -- conflict, and of an older app's upsert the update half does the work, from
  -- the stored row. One at a time per policy, so a create sent twice at once
  -- finds the first.
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.id::text, 0));
    if exists (select 1 from insurance_policies where id = new.id) then
      return new;
    end if;
  end if;

  -- A policy in another currency counts only through costs_cents.
  foreign_money := new.currency is not null
    and new.currency is distinct from insurance_household_currency(new.group_id);
  v_amount := case when foreign_money then new.costs_cents else new.premium_cents end;
  if tg_op = 'UPDATE' then
    v_old_amount := case
      when old.currency is not null and old.currency is distinct from insurance_household_currency(old.group_id) then old.costs_cents
      else old.premium_cents end;
  end if;

  want := not new.deleted and new.status in ('active', 'to_check', 'cancelling') and new.in_costs
    and coalesce(v_amount, 0) > 0 and new.created_by is not null and not new.private;
  v_cadence := case new.premium_period
    when 'week' then 'weekly' when 'fortnight' then 'fortnightly' when 'month' then 'monthly'
    when 'quarter' then 'quarterly' else 'yearly' end;

  -- A device sends the whole row back, so its line id can be old or missing.
  -- What the database holds decides.
  if tg_op = 'UPDATE' then
    stored_id := old.cost_item_id;
    stored_adopted := old.cost_item_adopted;
    was_private := old.private;
    was_in_costs := old.in_costs;
  else
    stored_id := new.cost_item_id;
    stored_adopted := new.cost_item_adopted;
    was_private := false;
    was_in_costs := new.in_costs;
  end if;
  own_deleted := exists (select 1 from cost_items where id = stored_id and group_id = new.group_id and deleted);
  turned_on := new.in_costs and not was_in_costs;
  if own_deleted and turned_on and not new.private then
    -- A person deleted the line in Costs, which turned the switch off, and now
    -- it is on again: the old line is let go and a fresh one is made, unless
    -- the row brings another line that counts.
    if new.cost_item_id is not distinct from stored_id
      or not exists (select 1 from cost_items where id = new.cost_item_id and group_id = new.group_id and not deleted) then
      new.cost_item_id := null;
      new.cost_item_adopted := false;
    end if;
  elsif stored_adopted and not new.cost_item_adopted then
    -- No screen lets go of an adopted line, so this is an old row. Keep the
    -- line marked as the person's own: nothing below may empty it.
    new.cost_item_id := stored_id;
    new.cost_item_adopted := true;
  elsif not new.cost_item_adopted and new.cost_item_id is distinct from stored_id
    and exists (select 1 from cost_items where id = stored_id and group_id = new.group_id and (not deleted or not was_private)) then
    new.cost_item_id := stored_id;
  elsif new.cost_item_adopted and not stored_adopted and new.cost_item_id is distinct from stored_id then
    -- The policy takes a line the person already had, so its own one goes.
    drop_id := stored_id;
  end if;

  if new.cost_item_id is not null then
    select * into line from cost_items where id = new.cost_item_id and group_id = new.group_id;
    if not found then
      new.cost_item_id := null;
    elsif line.deleted and not new.cost_item_adopted
      and (was_private or new.cost_item_id is distinct from stored_id) then
      -- The line this trigger removed while the policy was Just me: a shared
      -- policy gets a fresh one. A line that a person deleted in Costs is
      -- still the stored one, so it stays deleted.
      new.cost_item_id := null;
      line := null;
    end if;
  end if;
  if line.deleted and not new.private then
    -- The line a person deleted in Costs counts nothing, so the switch says so.
    new.in_costs := false;
    want := false;
  end if;

  -- A Just me policy keeps no line at all: an archived line still shows its
  -- name and price to the household, catches the bank payments and can be
  -- brought back by anyone. So its own line is removed and let go, with its
  -- bank rule. Making the policy shared again makes a fresh line.
  if new.private and not new.cost_item_adopted then
    drop_id := new.cost_item_id;
    new.cost_item_id := null;
  end if;
  if drop_id is not null then
    -- Members can still read a soft-deleted row through the API, so it keeps
    -- nothing of the policy.
    update cost_items
      set deleted = true, archived = true, name = 'Removed', provider = null,
          amount = 0, price_changes = '[]'::jsonb, notes = null
      where id = drop_id and group_id = new.group_id;
    delete from bank_links where cost_item_id = drop_id and group_id = new.group_id;
    update bank_transactions set cost_item_id = null, link_kind = null
      where cost_item_id = drop_id;
  end if;
  if new.private and not new.cost_item_adopted then
    return new;
  end if;

  if not want then
    -- Stop counting it, keep the history: the line is archived, not deleted.
    -- A line the policy adopted was the person's before the policy, so it
    -- stays as it is; they archive it in Costs if they stopped paying.
    if new.cost_item_id is not null and not line.archived and not line.deleted and not new.cost_item_adopted then
      update cost_items set archived = true where id = new.cost_item_id;
    end if;
    return new;
  end if;

  if new.cost_item_id is null then
    insert into cost_items (group_id, name, category, amount, cadence, is_estimate, start_date, provider, linked_section, created_by)
      values (
        new.group_id, new.title, 'insurance', v_amount, v_cadence, false,
        case when v_cadence = 'yearly' then coalesce(new.renews_on, new.starts_on, today) else coalesce(new.starts_on, today) end,
        new.provider, 'insurance', new.created_by
      )
      returning id into new.cost_item_id;
  else
    changes := coalesce(line.price_changes, '[]'::jsonb);
    if tg_op = 'UPDATE' and v_old_amount is distinct from v_amount then
      -- A renewal moves the date: the new price runs from the old renewal date.
      price_from := case
        when old.renews_on is not null and new.renews_on is distinct from old.renews_on then old.renews_on
        else today
      end;
      select coalesce(jsonb_agg(c order by c ->> 'from'), '[]'::jsonb) into changes
        from (
          -- Prices planned after it no longer hold: the newest answer wins.
          select c from jsonb_array_elements(changes) as t(c) where c ->> 'from' < to_char(price_from, 'YYYY-MM-DD')
          union all
          select jsonb_build_object('from', to_char(price_from, 'YYYY-MM-DD'), 'amount', v_amount)
        ) s;
    end if;
    -- A yearly line falls due on the policy's renewal day, so it moves when that
    -- day does. A renewal a year on keeps the day, and the line its past years.
    due_from := line.start_date;
    if tg_op = 'UPDATE' and v_cadence = 'yearly' and not new.cost_item_adopted and new.renews_on is not null
      and ((turned_on and line.archived) or old.premium_period is distinct from new.premium_period or old.renews_on is null
           or to_char(old.renews_on, 'MMDD') <> to_char(new.renews_on, 'MMDD')) then
      -- The new day's last time before now, and the day up to which the line's
      -- payments count as made. Today's counts when the new day was not long
      -- ago: a renewal that moves from today to yesterday was paid.
      last_due := (new.renews_on + make_interval(years => (extract(year from today) - extract(year from new.renews_on))::int))::date;
      if last_due > today then
        last_due := (new.renews_on + make_interval(years => (extract(year from today) - extract(year from new.renews_on))::int - 1))::date;
      end if;
      paid_by := case
        when old.renews_on is not null and old.premium_period is not distinct from new.premium_period and today - last_due < 183 then today
        else today - 1 end;
      if line.start_date <= paid_by then
        -- Payments have fallen due: the line starts as many years back as before.
        years_due := (extract(year from paid_by) - extract(year from line.start_date))::int;
        if line.start_date + make_interval(years => years_due) > paid_by then
          years_due := years_due - 1;
        end if;
        due_from := (new.renews_on + make_interval(years => (extract(year from last_due) - extract(year from new.renews_on))::int - years_due))::date;
      else
        not_before := least(coalesce(line.start_date, new.renews_on), line.created_at::date);
        due_from := (new.renews_on + make_interval(years => (extract(year from coalesce(line.start_date, new.renews_on)) - extract(year from new.renews_on))::int))::date;
        if due_from < not_before then
          due_from := (due_from + interval '1 year')::date;
        end if;
      end if;
      due_from := least(due_from, new.renews_on);
    end if;
    -- An adopted line keeps its own name and provider: the provider is often
    -- the bank statement's wording, which its payments already match.
    update cost_items
      set name = case when new.cost_item_adopted then name else new.title end,
          provider = case when new.cost_item_adopted then provider else new.provider end,
          cadence = v_cadence,
          start_date = due_from,
          archived = false,
          price_changes = changes,
          -- A line that has never changed price takes the price as its base.
          amount = case when jsonb_array_length(changes) = 0 then v_amount else amount end
      where id = new.cost_item_id
        and (((name is distinct from new.title or provider is distinct from new.provider) and not new.cost_item_adopted)
             or cost_items.cadence is distinct from v_cadence or archived
             or start_date is distinct from due_from
             or price_changes is distinct from changes
             or (jsonb_array_length(changes) = 0 and amount is distinct from v_amount));
  end if;

  -- The real payment from a bank feed lands on this line (bank_links in
  -- 20261022123000_bank_links), so it replaces the plan instead of adding to it.
  -- The rule belongs to whoever is saving, never to a name in the row: a
  -- rule moves its own author's payments, so nobody may write one for someone
  -- else.
  if length(btrim(coalesce(new.provider, ''))) >= 2 then
    insert into bank_links (cost_item_id, group_id, match, keep_amount, created_by)
      values (new.cost_item_id, new.group_id, btrim(new.provider), false, coalesce(auth.uid(), new.created_by))
      on conflict (cost_item_id) do nothing;
  end if;

  return new;
end;
$$;

revoke execute on function public.insurance_policies_sync_cost() from public, anon, authenticated;

-- A phone that has not heard of the delete sends its old row back with the
-- switch still on. That is not a person turning it on, so it stays off: the
-- row's stamp is older than the stored one. A device can keep the stamp at
-- milliseconds. Runs before trg_insurance_policies_handle_times (triggers run
-- by name), which replaces the stamp.
create or replace function public.insurance_policies_keep_switch_off()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  stored insurance_policies%rowtype;
begin
  if not new.in_costs or new.updated_at is null then
    return new;
  end if;
  select * into stored from insurance_policies where id = new.id and group_id = new.group_id;
  if found and not stored.in_costs
    and new.updated_at < date_trunc('milliseconds', stored.updated_at)
    and exists (select 1 from cost_items where id = stored.cost_item_id and group_id = stored.group_id and deleted) then
    new.in_costs := false;
  end if;
  return new;
end;
$$;

revoke execute on function public.insurance_policies_keep_switch_off() from public, anon, authenticated;

drop trigger if exists trg_insurance_policies_a_switch on public.insurance_policies;
create trigger trg_insurance_policies_a_switch
  before insert or update on public.insurance_policies
  for each row execute function public.insurance_policies_keep_switch_off();

-- Deleting a policy's line in Costs turns its switch off. Undo turns it on when
-- the delete turned it off: the policy was then changed after the line was. A
-- switch the person had turned off before is older, and stays off.
-- Only a change a person makes counts: at depth 0 it is not the policy's own
-- trigger that removes the line.
create or replace function public.cost_items_sync_policy_switch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update insurance_policies
    set in_costs = not new.deleted
    where cost_item_id = new.id
      and group_id = new.group_id
      and not deleted
      and in_costs = new.deleted
      and (new.deleted or updated_at >= old.updated_at);
  return null;
end;
$$;

revoke execute on function public.cost_items_sync_policy_switch() from public, anon, authenticated;

drop trigger if exists trg_cost_items_sync_policy_switch on public.cost_items;
create trigger trg_cost_items_sync_policy_switch
  after update of deleted on public.cost_items
  for each row
  when (old.deleted is distinct from new.deleted and (new.deleted or not new.archived) and pg_trigger_depth() = 0)
  execute function public.cost_items_sync_policy_switch();

-- One line per household and day for the shopping trip, and any number of other
-- grocery costs. Deleted lines count, as before. A line a trip already links to
-- is marked as the trip's own first, in case it was made without the mark.
update public.cost_items c
  set linked_section = 'groceries'
  where c.linked_section is null and c.category = 'grocery_estimate' and not c.is_estimate
    and exists (select 1 from public.grocery_sessions s where s.cost_item_id = c.id and s.group_id = c.group_id);
drop index if exists public.uniq_grocery_actual_cost_line;
create unique index uniq_grocery_actual_cost_line
  on public.cost_items (group_id, start_date)
  where category = 'grocery_estimate' and is_estimate = false and linked_section = 'groceries';

-- Joining a home (20261223120000) adds up only the two trips of a day, like the
-- index above: other grocery costs of that day move as they are. Otherwise unchanged.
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

  -- What a day's shopping trips cost (one line per day): one line with both
  -- amounts. Other grocery costs of that day move as they are.
  for r in
    select o.id as old_id, n.id as new_id, o.amount, o.deleted
    from cost_items o
    join cost_items n on n.group_id = p_to and n.start_date = o.start_date and n.category = 'grocery_estimate' and not n.is_estimate and n.linked_section = 'groceries'
    where o.group_id = p_from and o.category = 'grocery_estimate' and not o.is_estimate and o.linked_section = 'groceries'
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
      coalesce(o.override_total_cents, o.carried_cents + coalesce(o.receipt_total_cents, o.summed_total_cents)) as total
    from grocery_sessions o join grocery_sessions n on n.group_id = p_to and n.session_date = o.session_date
    where o.group_id = p_from
  loop
    update grocery_sessions n
    set summed_total_cents = n.summed_total_cents + r.summed_total_cents,
        carried_cents = n.carried_cents + r.carried_cents,
        override_total_cents = case
          when coalesce(n.override_total_cents, n.receipt_total_cents, r.override_total_cents, r.receipt_total_cents) is not null
            or (n.closed_at is null) <> (r.closed_at is null)
          then coalesce(n.override_total_cents, n.carried_cents + coalesce(n.receipt_total_cents, n.summed_total_cents)) + r.total end,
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
revoke all on function public.move_household(uuid, uuid, uuid) from public, anon, authenticated;

-- Statement payments already stored at midday UTC.
update public.bank_transactions
  set occurred_at = occurred_at - interval '2 hours',
      settled_at = case when (settled_at at time zone 'utc')::time = time '12:00' then settled_at - interval '2 hours' else settled_at end
  where source = 'csv'
    and (occurred_at at time zone 'utc')::time = time '12:00';
