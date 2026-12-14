-- Cars module (packages/core/src/modules/cars, HOUP-873): the household's cars.
--
-- Guy's reuse rule (Dec 11): "A mechanic is a contact, insurance is a doc with
-- the expiry in the doc, a fuel cost is a real cost". A car keeps only its name
-- and plate. Rego, warranty and insurance papers are Documents files with an
-- expiry (document_links), the mechanic is a contact (contact_links), fuel,
-- rego and service are Costs lines, the oil check is a Care job and the policy
-- is an Insurance policy, all through asset_links, which Places made for this.
--
-- Guy's security rule (Dec 11): a link is seen only by people who can see the
-- item it hangs on, and a link checks that both ends are in the same household.
--
-- Additive and safe ahead of code: a new table, functions replaced with more
-- branches, and checks and policies that only widen (every existing rule
-- stays). The module is gated on this migration with minSchema.

-- ── cars ────────────────────────────────────────────────────────────────────
create table if not exists cars (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  name text not null,
  -- The number plate ('ABC 123'), or null.
  plate text,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.cars to anon, authenticated, service_role;

create index if not exists idx_cars_group_updated_at on cars(group_id, updated_at);

alter table cars enable row level security;

drop policy if exists "Group members can manage cars" on cars;
create policy "Group members can manage cars"
  on cars for all
  using (is_group_member(group_id))
  with check (is_group_member(group_id));

drop trigger if exists trg_cars_handle_times on cars;
create trigger trg_cars_handle_times
  before insert or update on cars
  for each row execute function public.handle_times();

alter table cars replica identity full;

-- ── asset_links: cars, care jobs and the car's cost roles ───────────────────
create or replace function public.asset_link_place(p_type text, p_id uuid, p_group uuid)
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
      when 'place' then (select group_id from places where id = p_id)
      when 'cost_item' then (select group_id from cost_items where id = p_id)
      when 'household_task' then (select group_id from household_tasks where id = p_id)
      when 'insurance_policy' then (select group_id from insurance_policies where id = p_id)
      when 'car' then (select group_id from cars where id = p_id)
      when 'care_job' then (select group_id from care_jobs where id = p_id)
    end as g
  ) item;
$$;
revoke execute on function public.asset_link_place(text, uuid, uuid) from public, anon;
grant execute on function public.asset_link_place(text, uuid, uuid) to authenticated, service_role;

alter table asset_links drop constraint if exists asset_links_asset_type_check;
alter table asset_links add constraint asset_links_asset_type_check check (asset_type in ('place', 'car'));
alter table asset_links drop constraint if exists asset_links_entity_type_check;
alter table asset_links add constraint asset_links_entity_type_check
  check (entity_type in ('cost_item', 'insurance_policy', 'household_task', 'care_job'));
alter table asset_links drop constraint if exists asset_links_link_role_check;
alter table asset_links add constraint asset_links_link_role_check
  check (link_role in ('rent', 'mortgage', 'building_fees', 'fuel', 'rego', 'service'));
-- A role belongs to its kind of thing: rent on a place, fuel on a car.
alter table asset_links drop constraint if exists asset_links_role_fits_asset;
alter table asset_links add constraint asset_links_role_fits_asset check (
  link_role is null
  or (asset_type = 'place' and link_role in ('rent', 'mortgage', 'building_fees'))
  or (asset_type = 'car' and link_role in ('fuel', 'rego', 'service'))
);

-- Same as 20261211180000_places, plus care jobs (every member sees them).
drop policy if exists "Group members can manage asset links" on asset_links;
create policy "Group members can manage asset links"
  on asset_links for all
  using (
    is_group_member(group_id)
    -- The item, read as the person asking: a "Just me" to-do or policy hides its links.
    and (
      case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id and i.group_id = asset_links.group_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id and i.group_id = asset_links.group_id)
        when 'cost_item' then exists (select 1 from cost_items i where i.id = entity_id and i.group_id = asset_links.group_id)
        when 'care_job' then exists (select 1 from care_jobs i where i.id = entity_id and i.group_id = asset_links.group_id)
        else false
      end
      -- An item still on its way from a device: the link shows (it reveals
      -- nothing), and hides itself if the item turns out to be someone's private one.
      or asset_link_place(entity_type, entity_id, group_id) = 'missing'
    )
  )
  with check (
    is_group_member(group_id)
    and coalesce(asset_link_place(asset_type, asset_id, group_id), 'other') in ('same', 'missing')
    and case asset_link_place(entity_type, entity_id, group_id)
      when 'missing' then true
      when 'same' then case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id)
        when 'cost_item' then exists (select 1 from cost_items i where i.id = entity_id)
        when 'care_job' then exists (select 1 from care_jobs i where i.id = entity_id)
        else false
      end
      else false
    end
  );

-- ── Files and contacts on a car ─────────────────────────────────────────────
alter table document_links drop constraint if exists document_links_entity_type_check;
alter table document_links add constraint document_links_entity_type_check
  check (entity_type in ('cost_item', 'grocery_session', 'setup_item', 'recipe', 'event', 'household_task', 'insurance_policy', 'place', 'car'));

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
    end as g
  ) item;
$$;
revoke execute on function public.document_link_item_place(text, uuid, uuid) from public, anon;
grant execute on function public.document_link_item_place(text, uuid, uuid) to authenticated, service_role;

-- Same as 20261211180000_places, plus 'car'.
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
        else false
      end
      or (is_group_member(group_id) and document_link_item_place(entity_type, entity_id, group_id) = 'missing')
    )
  )
  with check (
    is_group_member(group_id)
    and exists (select 1 from documents d where d.id = document_id and d.group_id = document_links.group_id)
    and case document_link_item_place(entity_type, entity_id, group_id)
      when 'missing' then entity_type in ('household_task', 'insurance_policy', 'event', 'setup_item', 'cost_item', 'grocery_session', 'recipe', 'place', 'car')
      when 'same' then case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id)
        when 'event' then exists (select 1 from events i where i.id = entity_id)
        when 'setup_item' then exists (select 1 from setup_items i where i.id = entity_id)
        when 'place' then exists (select 1 from places i where i.id = entity_id)
        when 'car' then exists (select 1 from cars i where i.id = entity_id)
        else true
      end
      else false
    end
  );

alter table contact_links drop constraint if exists contact_links_entity_type_check;
alter table contact_links add constraint contact_links_entity_type_check
  check (entity_type in ('household_task', 'insurance_policy', 'place', 'car'));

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
        else false
      end
      else false
    end
  );

-- ── Realtime ────────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cars'
    ) then
    alter publication supabase_realtime add table cars;
  end if;
end $$;
