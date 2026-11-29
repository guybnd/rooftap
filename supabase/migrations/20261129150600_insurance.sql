-- Insurance module (packages/core/src/modules/insurance): the household's
-- policies, when each one renews, and what it costs.
--
-- One new group-scoped table, insurance_policies, with the full Legend-State
-- sync contract (created_at/updated_at + handle_times(), (group_id,
-- updated_at) index, deleted tombstone, replica identity full + realtime
-- publication), granted to the Data API roles.
--
-- A row with status 'skipped' is a kind of cover the household said it does
-- not need, so the "possible gaps" list stops offering it.
--
-- Two triggers keep the policy's links in step, however the policy changes
-- (either app, offline writes syncing later, the Assistant):
--   * insurance_policies_sync_cost (before write): a policy with a premium
--     and in_costs on owns one recurring cost line in Costs (category
--     insurance). A new premium is a price change on that line, from the old
--     renewal date when the policy was renewed, else from today, so past
--     months keep their price. It replaces any price planned after that day. A provider gets a bank link rule on the line,
--     so the real payment from a bank feed is filed under it and counts once.
--     The trigger never replaces a rule the household changed.
--   * insurance_policies_sync_reminder (after write): the policy's one open
--     renewal reminder is a household task keyed
--     `insurance-renewal:<policy id>:<renews_on>`, due remind_days_before the
--     renewal (the same pattern as care_jobs in 20261023120000_home_care).
--
-- Additive and safe ahead of code: a new table and triggers that act only on
-- its rows and on rows they made (linked_section 'insurance', the
-- insurance-renewal task key). The module is gated on this migration with
-- minSchema.

create table if not exists insurance_policies (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  kind text not null default 'other'
    check (kind in ('home', 'contents', 'home_contents', 'renters', 'landlord', 'car', 'health', 'life', 'income', 'pet', 'travel', 'other')),
  status text not null default 'active' check (status in ('active', 'skipped')),
  title text not null,
  provider text,
  policy_number text,
  -- Minor units (cents) for one premium_period.
  premium_cents integer check (premium_cents is null or premium_cents >= 0),
  premium_period text not null default 'year' check (premium_period in ('year', 'month')),
  -- The price on the renewal letter, before the household renews.
  renewal_premium_cents integer check (renewal_premium_cents is null or renewal_premium_cents >= 0),
  excess_cents integer check (excess_cents is null or excess_cents >= 0),
  renews_on date,
  claims_phone text,
  document_id uuid references documents(id) on delete set null,
  in_costs boolean not null default true,
  cost_item_id uuid references cost_items(id) on delete set null,
  remind boolean not null default true,
  remind_days_before integer not null default 30 check (remind_days_before between 0 and 120),
  -- "Just me": only created_by sees it (apps/web/src/lib/mcp/tool-data.ts).
  private boolean not null default false,
  -- Quotes the household got while comparing: [{ provider, cents, on, note }].
  quotes jsonb not null default '[]'::jsonb,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.insurance_policies to anon, authenticated, service_role;

create index if not exists idx_insurance_policies_group_updated_at on insurance_policies(group_id, updated_at);

alter table insurance_policies enable row level security;

drop policy if exists "Group members can manage insurance policies" on insurance_policies;
create policy "Group members can manage insurance policies"
  on insurance_policies for all
  using (is_group_member(group_id) and (not private or created_by = auth.uid()))
  with check (is_group_member(group_id) and (not private or created_by = auth.uid()));

-- Sync-ready: handle_times() keeps updated_at honest for changesSince pulls.
drop trigger if exists trg_insurance_policies_handle_times on insurance_policies;
create trigger trg_insurance_policies_handle_times
  before insert or update on insurance_policies
  for each row execute function public.handle_times();

alter table insurance_policies replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'insurance_policies'
    ) then
    alter publication supabase_realtime add table insurance_policies;
  end if;
end $$;

-- Keep the policy's one cost line (and its bank rule) in step with the policy.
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
  price_from date;
  line cost_items%rowtype;
  changes jsonb;
begin
  want := not new.deleted and new.status = 'active' and new.in_costs
    and coalesce(new.premium_cents, 0) > 0 and new.created_by is not null;
  v_cadence := case when new.premium_period = 'month' then 'monthly' else 'yearly' end;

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
        new.group_id, new.title, 'insurance', new.premium_cents, v_cadence, false,
        case when v_cadence = 'yearly' then coalesce(new.renews_on, today) else today end,
        new.provider, 'insurance', new.created_by
      )
      returning id into new.cost_item_id;
  else
    changes := coalesce(line.price_changes, '[]'::jsonb);
    if tg_op = 'UPDATE' and old.premium_cents is distinct from new.premium_cents then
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
          select jsonb_build_object('from', to_char(price_from, 'YYYY-MM-DD'), 'amount', new.premium_cents)
        ) s;
    end if;
    update cost_items
      set name = new.title,
          provider = new.provider,
          cadence = v_cadence,
          archived = false,
          price_changes = changes,
          -- A line that has never been paid yet takes the price as its base.
          amount = case when jsonb_array_length(changes) = 0 then new.premium_cents else amount end
      where id = new.cost_item_id
        and (name is distinct from new.title or provider is distinct from new.provider
             or cost_items.cadence is distinct from v_cadence or archived
             or price_changes is distinct from changes
             or (jsonb_array_length(changes) = 0 and amount is distinct from new.premium_cents));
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

drop trigger if exists trg_insurance_policies_sync_cost on insurance_policies;
create trigger trg_insurance_policies_sync_cost
  before insert or update on insurance_policies
  for each row execute function public.insurance_policies_sync_cost();

-- Keep the policy's one open renewal reminder task in step with the policy.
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
  want := not new.deleted and new.status = 'active' and new.remind and new.renews_on is not null;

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

drop trigger if exists trg_insurance_policies_sync_reminder on insurance_policies;
create trigger trg_insurance_policies_sync_reminder
  after insert or update on insurance_policies
  for each row execute function public.insurance_policies_sync_reminder();

-- Like every trigger function (20261120003000_lock_down_trigger_functions),
-- these run only as triggers.
revoke execute on function public.insurance_policies_sync_cost() from public, anon, authenticated;
revoke execute on function public.insurance_policies_sync_reminder() from public, anon, authenticated;
