-- Insurance: a policy can adopt a Costs line the household already has
-- (often one made from bank payments, with the payments filed under it),
-- instead of making a second line that would fight over the same payments.
--
-- cost_item_adopted marks a line the policy did not make. The trigger keeps
-- its price and cadence in step with the premium, but leaves its name and
-- provider alone, and does not archive it when the policy is cancelled or
-- removed.
--
-- Additive: a new column with a default. Rows written before it keep the old
-- behaviour, because the column is false for them.

alter table insurance_policies add column if not exists cost_item_adopted boolean not null default false;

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
    and coalesce(v_amount, 0) > 0 and new.created_by is not null;
  v_cadence := case new.premium_period
    when 'week' then 'weekly' when 'fortnight' then 'fortnightly' when 'month' then 'monthly'
    when 'quarter' then 'quarterly' else 'yearly' end;

  if new.cost_item_id is not null then
    select * into line from cost_items where id = new.cost_item_id and group_id = new.group_id;
    if not found then
      new.cost_item_id := null;
    end if;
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
  if length(btrim(coalesce(new.provider, ''))) >= 2 then
    insert into bank_links (cost_item_id, group_id, match, keep_amount, created_by)
      values (new.cost_item_id, new.group_id, btrim(new.provider), false, new.created_by)
      on conflict (cost_item_id) do nothing;
  end if;

  return new;
end;
$$;

revoke execute on function public.insurance_policies_sync_cost() from public, anon, authenticated;
