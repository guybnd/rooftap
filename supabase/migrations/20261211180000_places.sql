-- Places module (packages/core/src/modules/places, HOUP-836): flats and houses
-- the household pays for or is paid for.
--
-- Guy's reuse rule (Dec 11): a place keeps only its name, country and whether
-- we pay for it or are paid for it. Everything else is linked from the module
-- that owns it: cost lines, policies and to-dos through asset_links (shared
-- with Cars, HOUP-873), files through document_links and contacts through
-- contact_links. The only new data is the rent month log: in or late, and the
-- day it came in, with no amounts (Costs holds the money).
--
-- Guy's security rule (Dec 11): a link is seen only by people who can see the
-- item it hangs on, and a link checks that both ends are in the same household.
--
-- Every table has the Legend-State sync contract (handle_times(), the
-- (group_id, updated_at) index, a deleted tombstone, replica identity full
-- and the realtime publication) and the Data API grants
-- (apps/web/src/lib/migration-grants.test.ts).
--
-- Additive and safe ahead of code: new tables and functions, and two
-- entity_type checks that only widen. The module is gated on this migration
-- with minSchema.

-- ── places ──────────────────────────────────────────────────────────────────
create table if not exists places (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  name text not null,
  -- ISO country code ('AU', 'IL'), like contacts.country.
  country text,
  -- 'we_pay' (a rental we live in, a storage unit) or 'we_are_paid' (a flat we let).
  role text not null default 'we_are_paid' check (role in ('we_pay', 'we_are_paid')),
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.places to anon, authenticated, service_role;

create index if not exists idx_places_group_updated_at on places(group_id, updated_at);

alter table places enable row level security;

drop policy if exists "Group members can manage places" on places;
create policy "Group members can manage places"
  on places for all
  using (is_group_member(group_id))
  with check (is_group_member(group_id));

drop trigger if exists trg_places_handle_times on places;
create trigger trg_places_handle_times
  before insert or update on places
  for each row execute function public.handle_times();

alter table places replica identity full;

-- Where an asset or an item is, ignoring row-level security: 'missing', 'same'
-- (in this household) or 'other'. Answers only a member of p_group (null
-- otherwise), and says nothing more about the row.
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
    end as g
  ) item;
$$;
revoke execute on function public.asset_link_place(text, uuid, uuid) from public, anon;
grant execute on function public.asset_link_place(text, uuid, uuid) to authenticated, service_role;

-- ── place_rent_months ───────────────────────────────────────────────────────
-- One row per month that came in. A month with no row is missing.
create table if not exists place_rent_months (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  place_id uuid not null,
  -- The first day of the month ('2026-12-01').
  month date not null check (extract(day from month) = 1),
  status text not null default 'in' check (status in ('in', 'late')),
  came_in_on date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.place_rent_months to anon, authenticated, service_role;

create index if not exists idx_place_rent_months_group_updated_at on place_rent_months(group_id, updated_at);
-- One row per month, cleared or not. The apps and the Assistant give a month's
-- row the same id (core rentMonthId), so their writes meet on it (upsert by id).
create unique index if not exists idx_place_rent_months_place_month on place_rent_months(place_id, month);

alter table place_rent_months enable row level security;

-- The place must be in the same household (or still on its way from a device).
drop policy if exists "Group members can manage place rent months" on place_rent_months;
create policy "Group members can manage place rent months"
  on place_rent_months for all
  using (is_group_member(group_id))
  with check (
    is_group_member(group_id)
    and coalesce(asset_link_place('place', place_id, group_id), 'other') in ('same', 'missing')
  );

-- ── asset_links ─────────────────────────────────────────────────────────────
-- "Assigned to this": one row links a place (or later a car) to a cost line, a
-- policy or a to-do. link_role names what a cost line is for the place, so the
-- page can show its rent, mortgage and building fees.
create table if not exists asset_links (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  asset_type text not null check (asset_type in ('place')),
  asset_id uuid not null,
  entity_type text not null check (entity_type in ('cost_item', 'insurance_policy', 'household_task')),
  entity_id uuid not null,
  link_role text check (link_role in ('rent', 'mortgage', 'building_fees')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.asset_links to anon, authenticated, service_role;

create index if not exists idx_asset_links_group_updated_at on asset_links(group_id, updated_at);
create index if not exists idx_asset_links_asset on asset_links(asset_type, asset_id);
create index if not exists idx_asset_links_entity on asset_links(entity_type, entity_id);

alter table asset_links enable row level security;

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
        else false
      end
      else false
    end
  );

drop trigger if exists trg_asset_links_handle_times on asset_links;
create trigger trg_asset_links_handle_times
  before insert or update on asset_links
  for each row execute function public.handle_times();

alter table asset_links replica identity full;

-- A link row only syncs when it changes. When a to-do or a policy stops being
-- "Just me" (or changes hands), its links become visible to more people, so
-- touch them too. Replaces the contacts version and keeps what it did.
create or replace function public.touch_links_on_privacy_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_type text := case tg_table_name
    when 'household_tasks' then 'household_task'
    when 'insurance_policies' then 'insurance_policy'
  end;
begin
  if tg_table_name = 'contacts' then
    update contact_links set updated_at = now() where contact_id = new.id and group_id = new.group_id;
  else
    update contact_links set updated_at = now() where entity_type = v_type and entity_id = new.id and group_id = new.group_id;
    update asset_links set updated_at = now() where entity_type = v_type and entity_id = new.id and group_id = new.group_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.touch_links_on_privacy_change() from public, anon, authenticated;

-- ── Files and contacts on a place ───────────────────────────────────────────
alter table document_links drop constraint if exists document_links_entity_type_check;
alter table document_links add constraint document_links_entity_type_check
  check (entity_type in ('cost_item', 'grocery_session', 'setup_item', 'recipe', 'event', 'household_task', 'insurance_policy', 'place'));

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
    end as g
  ) item;
$$;
revoke execute on function public.document_link_item_place(text, uuid, uuid) from public, anon;
grant execute on function public.document_link_item_place(text, uuid, uuid) to authenticated, service_role;

-- Same as 20261211150000_just_me_files, plus 'place' (read through the
-- places table as the person asking, like the other item kinds).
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
        else false
      end
      or (is_group_member(group_id) and document_link_item_place(entity_type, entity_id, group_id) = 'missing')
    )
  )
  with check (
    is_group_member(group_id)
    and exists (select 1 from documents d where d.id = document_id and d.group_id = document_links.group_id)
    and case document_link_item_place(entity_type, entity_id, group_id)
      when 'missing' then entity_type in ('household_task', 'insurance_policy', 'event', 'setup_item', 'cost_item', 'grocery_session', 'recipe', 'place')
      when 'same' then case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id)
        when 'event' then exists (select 1 from events i where i.id = entity_id)
        when 'setup_item' then exists (select 1 from setup_items i where i.id = entity_id)
        when 'place' then exists (select 1 from places i where i.id = entity_id)
        else true
      end
      else false
    end
  );

alter table contact_links drop constraint if exists contact_links_entity_type_check;
alter table contact_links add constraint contact_links_entity_type_check
  check (entity_type in ('household_task', 'insurance_policy', 'place'));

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
        else false
      end
      else false
    end
  );

-- ── Realtime ────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['places', 'place_rent_months', 'asset_links'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table %I', t);
      end if;
    end loop;
  end if;
end $$;
