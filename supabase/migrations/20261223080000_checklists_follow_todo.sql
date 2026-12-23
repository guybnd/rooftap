-- A checklist on a Just me to-do is Just me too (HOUP-1085, bug hunt).
--
-- "Add checklist" copies the to-do's title into a list that the whole
-- household could read. The database now keeps a list as private as its to-do:
--   1. checklists.private and private_to say who a list is for;
--   2. a trigger sets both from the linked to-do on every write, so it does not
--      matter which version of the app writes, or what an old device sends back;
--   3. a to-do that changes takes its list along, both ways;
--   4. the items follow the list;
--   5. deleting an account deletes that person's Just me lists.
--
-- Safe before the matching app code: two new columns with defaults, no app
-- writes them, and lists with no Just me to-do stay as they are.

alter table public.checklists add column if not exists private boolean not null default false;
alter table public.checklists add column if not exists private_to uuid references auth.users(id) on delete set null;

-- Reads the to-do whoever asks, so a list can never point at a to-do the
-- writer can't see and stay public.
create or replace function public.checklist_follows_todo()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  todo record;
  source record;
begin
  if new.linked_task_id is not null then
    select private, assigned_to into todo from household_tasks where id = new.linked_task_id and group_id = new.group_id;
    if found then
      new.private := todo.private;
      new.private_to := case when todo.private then todo.assigned_to end;
      return new;
    end if;
  end if;

  -- No to-do to ask (unlinked, or not here yet): who the list is for stays.
  -- The apps write every edit as an upsert, which runs this as an insert
  -- first, so ask the table and not tg_op whether the list is new.
  select private, private_to into source from checklists where id = new.id;
  if found then
    new.private := source.private;
    new.private_to := source.private_to;
    return new;
  end if;

  -- A new run of a Just me list.
  select private, private_to into source from checklists where id = new.source_checklist_id and group_id = new.group_id;
  if found and source.private then
    new.private := true;
    new.private_to := source.private_to;
  elsif new.linked_task_id is not null then
    -- The list came before its to-do (the two sync apart): only for its maker
    -- until the to-do arrives and says otherwise. The lock makes a to-do that
    -- is being saved right now finish first, or wait until it can see the list.
    perform pg_advisory_xact_lock(hashtextextended(new.linked_task_id::text, 0));
    select private, assigned_to into todo from household_tasks where id = new.linked_task_id and group_id = new.group_id;
    new.private := case when found then todo.private else true end;
    new.private_to := case when not found then coalesce(auth.uid(), new.created_by) when todo.private then todo.assigned_to end;
  elsif new.private then
    new.private_to := coalesce(auth.uid(), new.private_to, new.created_by);
  else
    new.private_to := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.checklist_follows_todo() from public, anon, authenticated;

-- "a_": before the other triggers, which read the row as it will be.
create or replace trigger a_checklist_follows_todo before insert or update on public.checklists
  for each row execute function public.checklist_follows_todo();

create or replace function public.todo_takes_checklist_along()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.id::text, 0));
  end if;
  with moved as (
    -- The trigger above works out the new values. The new updated_at is what
    -- makes the other devices fetch a list that is shared again.
    update checklists c set updated_at = now()
    where c.linked_task_id = new.id
      and c.group_id = new.group_id
      and (c.private, c.private_to) is distinct from (new.private, case when new.private then new.assigned_to end)
    returning c.id
  )
  update checklist_task_items i set updated_at = now() from moved where i.checklist_id = moved.id;
  return null;
end;
$$;

revoke execute on function public.todo_takes_checklist_along() from public, anon, authenticated;

create or replace trigger todo_takes_checklist_along after insert or update of private, assigned_to on public.household_tasks
  for each row execute function public.todo_takes_checklist_along();

-- Lists that show a Just me title today.
update public.checklists c set private = true
from public.household_tasks t
where t.id = c.linked_task_id and t.group_id = c.group_id and t.private;

drop policy if exists "Group members can manage checklists" on public.checklists;
create policy "Group members can manage checklists"
  on public.checklists for all
  using (is_group_member(group_id) and (not private or private_to = auth.uid()))
  with check (is_group_member(group_id) and (not private or private_to = auth.uid()));

-- An item is as private as its list, which the first part reads as the person
-- asking. A list that is not here at all is no secret: lists and items sync
-- apart, and an item that comes first must get the foreign key error, which the
-- apps retry. A refusal from this policy they drop for good.
create or replace function public.checklist_exists(list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select exists (select 1 from checklists where id = list_id) $$;

revoke execute on function public.checklist_exists(uuid) from public;
grant execute on function public.checklist_exists(uuid) to anon, authenticated, service_role;

drop policy if exists "Group members can manage checklist task items" on public.checklist_task_items;
create policy "Group members can manage checklist task items"
  on public.checklist_task_items for all
  using (
    is_group_member(group_id)
    and (
      exists (select 1 from checklists c where c.id = checklist_id and c.group_id = checklist_task_items.group_id)
      or not checklist_exists(checklist_id)
    )
  )
  with check (
    is_group_member(group_id)
    and (
      exists (select 1 from checklists c where c.id = checklist_id and c.group_id = checklist_task_items.group_id)
      or not checklist_exists(checklist_id)
    )
  );

-- As in 20261223040000_just_me_owner_gone.sql, plus the lists.
create or replace function public.delete_just_me_rows()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from checklists where private and private_to = old.id;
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
