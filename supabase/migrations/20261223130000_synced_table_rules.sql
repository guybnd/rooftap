-- Three synced tables refused what the apps send them, and eight never told the
-- other devices about a change. The apps save every
-- change as an upsert, and Postgres checks an upsert against the INSERT policy
-- too, so a table whose INSERT policy names the creator refuses a housemate's
-- edit that its UPDATE policy allows. apps/web/src/lib/synced-tables.test.ts
-- checks every synced table for these rules.
--
-- Additive and safe before the app code ships: nothing here takes away a right.

-- ── place_rent_months: the sync clock every synced table has ────────────────
-- The apps send no created_at or updated_at and handle_times() fills them in.
-- Without the trigger every month was refused (not-null created_at), and a
-- change by the Assistant never moved updated_at, so other devices missed it.
drop trigger if exists trg_place_rent_months_handle_times on place_rent_months;
create trigger trg_place_rent_months_handle_times
  before insert or update on place_rent_months
  for each row execute function public.handle_times();

alter table place_rent_months replica identity full;

-- ── documents: anyone who can see a file can rename, move and delete it ─────
-- True when this is a file the household already has, still shared, and still
-- named as its uploader's. Runs as its owner because a policy on documents
-- can't read documents itself. It answers only a member of the household, and
-- never about a "Just me" file.
create or replace function public.document_is_shared(p_id uuid, p_group uuid, p_uploader uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select is_group_member(p_group) and exists (
    select 1 from documents d
    where d.id = p_id and d.group_id = p_group and not d.private and d.uploaded_by is not distinct from p_uploader
  );
$$;
revoke execute on function public.document_is_shared(uuid, uuid, uuid) from public, anon;
grant execute on function public.document_is_shared(uuid, uuid, uuid) to authenticated, service_role;

-- A new file still carries its uploader's own name. Only the uploader can make
-- a file "Just me" (the UPDATE policy), so a private row is theirs alone here too.
drop policy if exists "Group members can add documents" on documents;
create policy "Group members can add documents"
  on documents for insert
  with check (
    is_group_member(group_id)
    and (
      uploaded_by = auth.uid()
      or (not private and public.document_is_shared(id, group_id, uploaded_by))
    )
  );

drop policy if exists "Uploader or group owner can delete documents" on documents;
drop policy if exists "Group members can delete documents" on documents;
create policy "Group members can delete documents"
  on documents for delete
  using (is_group_member(group_id) and (not private or uploaded_by = auth.uid()));

-- ── saved_searches: removing one is a change (deleted = true) ───────────────
drop policy if exists "Group members can update saved searches" on saved_searches;
create policy "Group members can update saved searches"
  on saved_searches for update
  using (is_group_member(group_id))
  with check (is_group_member(group_id));

drop policy if exists "Group members can create saved searches" on saved_searches;
create policy "Group members can create saved searches"
  on saved_searches for insert
  with check (is_group_member(group_id));

-- ── Realtime for the synced tables that were never published ────────────────
-- Another device heard of a change in these only at its next pull. Full replica
-- identity (as every synced table has) sends a changed row whole, long texts
-- that did not change included. Row-level security still decides who gets an
-- added or changed row, and a deleted one carries its id alone. None of these
-- tables has private rows.
do $$
declare
  t text;
begin
  foreach t in array array[
    'saved_searches', 'apartments', 'appointments', 'agents', 'apartment_agents',
    'apartment_comments', 'checklist_items', 'checklist_responses'
  ] loop
    execute format('alter table public.%I replica identity full', t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ── A policy sent as new twice makes no second line in Costs ────────────────
-- BEFORE INSERT triggers run before Postgres finds that the id is taken, also
-- with "on conflict do nothing". So a policy that a device sent as new once
-- more (its answer was lost, or a housemate had made the policy Just me and it
-- could no longer read it) got a fresh shared line with its name and price.
-- The body is the one of 20261223030000, but for the start of the insert half.
-- Of the BEFORE INSERT triggers on synced tables this is the only one that
-- writes to another table (synced-tables.test.ts).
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
  drop_id uuid;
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
  else
    stored_id := new.cost_item_id;
    stored_adopted := new.cost_item_adopted;
    was_private := false;
  end if;
  if stored_adopted and not new.cost_item_adopted then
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
    if new.cost_item_id is not null and not line.archived and not new.cost_item_adopted then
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
    -- An adopted line keeps its own name and provider: the provider is often
    -- the bank statement's wording, which its payments already match.
    update cost_items
      set name = case when new.cost_item_adopted then name else new.title end,
          provider = case when new.cost_item_adopted then provider else new.provider end,
          cadence = v_cadence,
          archived = false,
          price_changes = changes,
          -- A line that has never changed price takes the price as its base.
          amount = case when jsonb_array_length(changes) = 0 then v_amount else amount end
      where id = new.cost_item_id
        and (((name is distinct from new.title or provider is distinct from new.provider) and not new.cost_item_adopted)
             or cost_items.cadence is distinct from v_cadence or archived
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

-- ── The stamp of a row only goes forward ────────────────────────────────────
-- A device saves a change only while the row still has the stamp it saw, and
-- takes a row that comes in live only when its stamp is newer. A server clock
-- that stepped back broke the second. A whole millisecond, because the apps
-- keep times at that precision.
--
-- The stamp is the time of the write (clock_timestamp), no longer that of the
-- start of its transaction. A device asks for the rows from after the newest
-- one it has, so it misses a row that commits later with an older stamp, and
-- this way that can happen only between the write and the commit. Two rows of
-- one transaction no longer share a stamp. Nothing counts on that: they become
-- visible together.
create or replace function public.handle_times()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  old_row jsonb;
  new_row jsonb;
begin
  if (tg_op = 'INSERT') then
    new.created_at := coalesce(new.created_at, now());
    -- A stamp that was sent stays: the guard below reads it in the update half of an older app's upsert.
    new.updated_at := coalesce(new.updated_at, clock_timestamp());
  else
    -- keep-deleted guard (see 20261108170000_stale_update_keeps_delete.sql)
    old_row := to_jsonb(old);
    if old_row ? 'deleted' and (old_row ->> 'deleted')::boolean then
      new_row := to_jsonb(new);
      if not coalesce((new_row ->> 'deleted')::boolean, false)
        and new.updated_at is not null
        and old.updated_at is not null
        and new.updated_at < old.updated_at - interval '1 second' then
        new := jsonb_populate_record(new, jsonb_build_object('deleted', true));
      end if;
    end if;
    new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 millisecond');
    new.created_at := old.created_at;  -- created_at is immutable
  end if;
  return new;
end;
$$;
