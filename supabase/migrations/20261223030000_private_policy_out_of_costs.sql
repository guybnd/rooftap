-- A "Just me" insurance policy stays out of Costs (security audit, Dec 11
-- 2026). Costs has no private lines, so a private policy's line showed its
-- title, provider and price to the whole household. While a policy is
-- private the trigger makes no line and removes the one it made (soft delete,
-- with its bank rule); making it shared again makes a fresh line. A line the policy adopted was the
-- person's before the policy, so it is left as it is.
--
-- Additive: the trigger body changes and existing private policies' own
-- lines are soft-deleted. Older app code works unchanged.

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
  -- What the database holds decides: read the stored row, also on the insert
  -- half of an upsert, where it is not in OLD.
  if tg_op = 'UPDATE' then
    stored_id := old.cost_item_id;
    stored_adopted := old.cost_item_adopted;
    was_private := old.private;
  else
    select cost_item_id, cost_item_adopted, private into stored_id, stored_adopted, was_private
      from insurance_policies where id = new.id and group_id = new.group_id;
    if not found then
      stored_id := new.cost_item_id;
      stored_adopted := new.cost_item_adopted;
      was_private := false;
    end if;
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

-- Existing Just me policies let go of their own line: the trigger above
-- removes it and its bank rule.
-- The reminder trigger stays out of it, so a deleted reminder is not made again.
alter table insurance_policies disable trigger trg_insurance_policies_sync_reminder;
update insurance_policies
  set cost_item_id = cost_item_id
  where private
    and not cost_item_adopted
    and cost_item_id is not null;
alter table insurance_policies enable trigger trg_insurance_policies_sync_reminder;
