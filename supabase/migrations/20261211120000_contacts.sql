-- Contacts module (packages/core/src/modules/contacts, HOUP-839): brokers,
-- agents and providers, linked from policies and to-dos.
--
-- Two group-scoped tables with the full Legend-State sync contract
-- (created_at/updated_at + handle_times(), (group_id, updated_at) index,
-- deleted tombstone, replica identity full + realtime publication), granted
-- to the Data API roles (apps/web/src/lib/migration-grants.test.ts).
--
-- Guy's security rule (Dec 11): a "Just me" contact is seen only by the
-- person who made it, and a link is seen only by people who can see both its
-- contact and the item it hangs on. A link checks that both ends are in the
-- same household.
--
-- Additive and safe ahead of code: new tables and a new function only. The
-- module is gated on this migration with minSchema.

create table if not exists contacts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  name text not null,
  role text,
  -- ISO country code ('AU', 'IL'), like insurance_policies.country.
  country text,
  phone text,
  email text,
  office text,
  notes text,
  -- "Just me": only created_by sees it (apps/web/src/lib/mcp/tool-data.ts).
  private boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.contacts to anon, authenticated, service_role;

create index if not exists idx_contacts_group_updated_at on contacts(group_id, updated_at);

alter table contacts enable row level security;

drop policy if exists "Group members can manage contacts" on contacts;
create policy "Group members can manage contacts"
  on contacts for all
  using (is_group_member(group_id) and (not private or created_by = auth.uid()))
  with check (is_group_member(group_id) and (not private or created_by = auth.uid()));

drop trigger if exists trg_contacts_handle_times on contacts;
create trigger trg_contacts_handle_times
  before insert or update on contacts
  for each row execute function public.handle_times();

alter table contacts replica identity full;

-- One link between a contact and an item. No foreign key on contact_id: the
-- apps save a new contact and its link on the device first and send them in
-- any order, so the policy below checks the contact instead.
create table if not exists contact_links (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  contact_id uuid not null,
  entity_type text not null check (entity_type in ('household_task', 'insurance_policy')),
  entity_id uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

grant select, insert, update, delete on public.contact_links to anon, authenticated, service_role;

create index if not exists idx_contact_links_group_updated_at on contact_links(group_id, updated_at);
create index if not exists idx_contact_links_contact on contact_links(contact_id);
create index if not exists idx_contact_links_entity on contact_links(entity_type, entity_id);

-- Where a contact or an item is, ignoring row-level security: 'missing',
-- 'same' (in this household) or 'other'. Answers only a member of p_group
-- (null otherwise), and says nothing more about the row.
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
    end as g
  ) item;
$$;
revoke execute on function public.contact_link_place(text, uuid, uuid) from public, anon;
grant execute on function public.contact_link_place(text, uuid, uuid) to authenticated, service_role;

alter table contact_links enable row level security;

drop policy if exists "Group members can manage contact links" on contact_links;
create policy "Group members can manage contact links"
  on contact_links for all
  using (
    is_group_member(group_id)
    -- The contact, read as the person asking: a "Just me" contact hides its links.
    and (
      exists (select 1 from contacts c where c.id = contact_id and c.group_id = contact_links.group_id)
      or contact_link_place('contact', contact_id, group_id) = 'missing'
    )
    -- The item, read as the person asking: a "Just me" to-do or policy hides its links.
    and (
      case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id and i.group_id = contact_links.group_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id and i.group_id = contact_links.group_id)
        else false
      end
      -- An item still on its way from a device: the link shows (it reveals
      -- nothing), and hides itself if the item turns out to be someone's private one.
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
        else false
      end
      else false
    end
  );

drop trigger if exists trg_contact_links_handle_times on contact_links;
create trigger trg_contact_links_handle_times
  before insert or update on contact_links
  for each row execute function public.handle_times();

alter table contact_links replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'contacts'
    ) then
      alter publication supabase_realtime add table contacts;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'contact_links'
    ) then
      alter publication supabase_realtime add table contact_links;
    end if;
  end if;
end $$;

-- A link row only syncs when it changes. When a contact or an item stops
-- being "Just me" (or changes hands), its links become visible to more
-- people, so touch them: their updated_at moves and the next delta pull
-- brings them. (File links are read on demand, not synced, so they need none.)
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
  end if;
  return new;
end;
$$;
revoke execute on function public.touch_links_on_privacy_change() from public, anon, authenticated;

drop trigger if exists trg_contacts_touch_links on contacts;
create trigger trg_contacts_touch_links
  after update of private, created_by on contacts
  for each row when (old.private is distinct from new.private or old.created_by is distinct from new.created_by)
  execute function public.touch_links_on_privacy_change();

drop trigger if exists trg_household_tasks_touch_links on household_tasks;
create trigger trg_household_tasks_touch_links
  after update of private, assigned_to on household_tasks
  for each row when (old.private is distinct from new.private or old.assigned_to is distinct from new.assigned_to)
  execute function public.touch_links_on_privacy_change();

drop trigger if exists trg_insurance_policies_touch_links on insurance_policies;
create trigger trg_insurance_policies_touch_links
  after update of private, created_by on insurance_policies
  for each row when (old.private is distinct from new.private or old.created_by is distinct from new.created_by)
  execute function public.touch_links_on_privacy_change();

-- A contact keeps the person who added it: nobody can take over someone
-- else's shared contact and hide it from the household with "Just me".
create or replace function public.contacts_keep_creator()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.created_by is not null and new.created_by is distinct from old.created_by then
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_contacts_keep_creator on contacts;
create trigger trg_contacts_keep_creator
  before update on contacts
  for each row execute function public.contacts_keep_creator();
