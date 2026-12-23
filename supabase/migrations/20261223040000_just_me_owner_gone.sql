-- Just me rows never turn into household rows (HOUP-1079, security audit).
--
-- The rule for to-dos, groceries, setup items and events showed a private row
-- with no owner to the whole household. Deleting an account empties the owner
-- (on delete set null), so everything that person had kept to themselves
-- appeared for the people they lived with. Now:
--   1. a private row with no owner is visible to nobody;
--   2. a person who saves a private row with no owner becomes its owner;
--   3. deleting an account deletes that person's Just me rows, as it already
--      does with their Just me files.
--
-- Safe before the matching app code: the apps always save an owner with a
-- private row, and no column or table changes.

-- Rows the household can see today stay visible: they become shared rows.
update public.household_tasks set private = false where private and assigned_to is null;
update public.grocery_items set private = false where private and assigned_to is null;
update public.setup_items set private = false where private and assigned_to is null;
update public.events set private = false where private and created_by is null;

-- 2. Runs before the row-level check. The first letter puts it before the
-- other triggers, which read the owner. The argument names the owner column.
create or replace function public.just_me_needs_owner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.private and auth.uid() is not null and (to_jsonb(new) ->> tg_argv[0]) is null then
    if tg_argv[0] = 'assigned_to' then
      new.assigned_to := auth.uid();
    else
      new.created_by := auth.uid();
    end if;
  end if;
  return new;
end;
$$;

create or replace trigger a_just_me_needs_owner before insert or update on public.household_tasks
  for each row execute function public.just_me_needs_owner('assigned_to');
create or replace trigger a_just_me_needs_owner before insert or update on public.grocery_items
  for each row execute function public.just_me_needs_owner('assigned_to');
create or replace trigger a_just_me_needs_owner before insert or update on public.setup_items
  for each row execute function public.just_me_needs_owner('assigned_to');
create or replace trigger a_just_me_needs_owner before insert or update on public.events
  for each row execute function public.just_me_needs_owner('created_by');

-- 1.
drop policy if exists "Group members can manage household tasks" on public.household_tasks;
create policy "Group members can manage household tasks"
  on public.household_tasks for all
  using (is_group_member(group_id) and (not private or assigned_to = auth.uid()))
  with check (is_group_member(group_id) and (not private or assigned_to = auth.uid()));

drop policy if exists "Group members can manage grocery items" on public.grocery_items;
create policy "Group members can manage grocery items"
  on public.grocery_items for all
  using (is_group_member(group_id) and (not private or assigned_to = auth.uid()))
  with check (is_group_member(group_id) and (not private or assigned_to = auth.uid()));

drop policy if exists "Group members can manage setup items" on public.setup_items;
create policy "Group members can manage setup items"
  on public.setup_items for all
  using (is_group_member(group_id) and (not private or assigned_to = auth.uid()))
  with check (is_group_member(group_id) and (not private or assigned_to = auth.uid()));

drop policy if exists "Group members can manage events" on public.events;
create policy "Group members can manage events"
  on public.events for all
  using (is_group_member(group_id) and (not private or created_by = auth.uid()))
  with check (is_group_member(group_id) and (not private or created_by = auth.uid()));

-- 3. On the account itself, so it also holds when an operator deletes a user
-- by hand. Files and receipts go through on delete cascade and the app.
create or replace function public.delete_just_me_rows()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from household_tasks where private and assigned_to = old.id;
  delete from grocery_items where private and assigned_to = old.id;
  delete from setup_items where private and assigned_to = old.id;
  delete from events where private and created_by = old.id;
  delete from contacts where private and created_by = old.id;
  delete from insurance_policies where private and created_by = old.id;
  delete from loyalty_cards where private and created_by = old.id;
  return old;
end;
$$;

revoke execute on function public.delete_just_me_rows() from public, anon, authenticated;

create or replace trigger on_auth_user_deleted_just_me
  before delete on auth.users
  for each row execute function public.delete_just_me_rows();

-- A contact keeps its creator whatever a member sends, but not when the
-- creator's account goes: the old rule put the deleted person's id back.
create or replace function public.contacts_keep_creator()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null and old.created_by is not null and new.created_by is distinct from old.created_by then
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;
