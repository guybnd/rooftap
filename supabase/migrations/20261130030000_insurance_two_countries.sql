-- Insurance for a household in more than one country (packages/core/src/
-- modules/insurance): a currency and country per policy, more statuses for a
-- review (to check, cancelling, cancelled), weekly, fortnightly and quarterly
-- premiums, who a policy covers, and a few plain facts (start date, who
-- requires it, a link to its document).
--
-- Costs keeps one currency per household. A policy in another currency gets
-- a Costs line only when it has costs_cents: the amount that leaves the
-- household's account each period, in the household's currency.
--
-- Additive and safe ahead of code: new nullable or defaulted columns, and
-- wider check lists that every existing row already meets. The triggers keep
-- their behaviour for rows that leave the new columns alone.

alter table insurance_policies add column if not exists currency text;
alter table insurance_policies add column if not exists country text;
alter table insurance_policies add column if not exists costs_cents integer check (costs_cents is null or costs_cents >= 0);
-- Household members the policy covers; covered_other names anyone else.
alter table insurance_policies add column if not exists covered_user_ids uuid[] not null default '{}';
alter table insurance_policies add column if not exists covered_other text;
alter table insurance_policies add column if not exists starts_on date;
-- Who requires the cover, for example the bank for a mortgage.
alter table insurance_policies add column if not exists required_by text;
-- A link to the policy document outside Rooftap (an email or a PDF online).
alter table insurance_policies add column if not exists document_url text;

alter table insurance_policies drop constraint if exists insurance_policies_kind_check;
alter table insurance_policies add constraint insurance_policies_kind_check
  check (kind in ('home', 'contents', 'home_contents', 'renters', 'landlord', 'car', 'health', 'supplementary_health',
                  'life', 'mortgage_life', 'income', 'disability', 'pension_cover', 'pet', 'travel', 'other'));

alter table insurance_policies drop constraint if exists insurance_policies_status_check;
alter table insurance_policies add constraint insurance_policies_status_check
  check (status in ('active', 'to_check', 'cancelling', 'cancelled', 'skipped'));

alter table insurance_policies drop constraint if exists insurance_policies_premium_period_check;
alter table insurance_policies add constraint insurance_policies_premium_period_check
  check (premium_period in ('week', 'fortnight', 'month', 'quarter', 'year'));

alter table insurance_policies drop constraint if exists insurance_policies_currency_check;
alter table insurance_policies add constraint insurance_policies_currency_check
  check (currency is null or currency ~ '^[A-Z]{3}$');
alter table insurance_policies drop constraint if exists insurance_policies_country_check;
alter table insurance_policies add constraint insurance_policies_country_check
  check (country is null or country ~ '^[A-Z]{2}$');

-- The household's own currency: groups.currency, else the region's.
create or replace function public.insurance_household_currency(p_group uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(g.currency, case upper(g.region)
    when 'AU' then 'AUD' when 'NZ' then 'NZD' when 'IL' then 'ILS' when 'GB' then 'GBP' when 'US' then 'USD'
    when 'CA' then 'CAD' when 'DE' then 'EUR' when 'FR' then 'EUR' when 'NL' then 'EUR' when 'AT' then 'EUR'
    when 'IE' then 'EUR' when 'ES' then 'EUR' when 'IT' then 'EUR' else null end)
  from groups g where g.id = p_group
$$;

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
    if new.cost_item_id is not null and not line.archived then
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
    update cost_items
      set name = new.title,
          provider = new.provider,
          cadence = v_cadence,
          archived = false,
          price_changes = changes,
          -- A line that has never changed price takes the price as its base.
          amount = case when jsonb_array_length(changes) = 0 then v_amount else amount end
      where id = new.cost_item_id
        and (name is distinct from new.title or provider is distinct from new.provider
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

create or replace function public.insurance_policies_sync_reminder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  want boolean;
  key text;
  due date;
  keep_id uuid;
  label text;
  today date := (now() at time zone 'utc')::date;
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

  key := 'insurance-renewal:' || new.id || ':' || to_char(new.renews_on, 'YYYY-MM-DD');
  due := greatest(new.renews_on - new.remind_days_before, today);
  label := 'Check the ' || new.title || ' renewal';

  select id into keep_id
    from household_tasks
    where group_id = new.group_id
      and template_key like 'insurance-renewal:' || new.id || ':%'
      and not done and not deleted
    order by (template_key = key) desc, updated_at desc
    limit 1;

  if keep_id is null then
    -- A reminder already finished for this renewal stays finished.
    if exists (select 1 from household_tasks where group_id = new.group_id and template_key = key and done and not deleted) then
      return null;
    end if;
    insert into household_tasks (group_id, title, due_date, recurrence_days, done, assigned_to, private, template_key, notes, sort_order)
      values (new.group_id, label, due, null, false, case when new.private then new.created_by end, new.private, key, 'From Insurance.', 0);
  else
    update household_tasks
      set title = label, due_date = due, template_key = key, private = new.private,
          assigned_to = case when new.private then new.created_by else assigned_to end
      where id = keep_id
        and (title is distinct from label or due_date is distinct from due
             or template_key is distinct from key or private is distinct from new.private);
    update household_tasks
      set deleted = true
      where group_id = new.group_id
        and template_key like 'insurance-renewal:' || new.id || ':%'
        and not done and not deleted and id <> keep_id;
  end if;
  return null;
end;
$$;

revoke execute on function public.insurance_household_currency(uuid) from public, anon, authenticated;
revoke execute on function public.insurance_policies_sync_cost() from public, anon, authenticated;
revoke execute on function public.insurance_policies_sync_reminder() from public, anon, authenticated;
