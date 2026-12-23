-- Two facts a repeating to-do needs when it is ticked off:
--   repeat_anchor  the date its rule gave, kept when someone snoozes it, so a
--                  fortnightly to-do pushed back three days still counts its
--                  two weeks from the day the rule picked.
--   repeated_from  the finished to-do this copy came from. The trigger below
--                  uses it to give the copy the same places, cars, contacts
--                  and files.
-- Both are nullable and unused by apps that predate them, so this is safe to
-- run before the matching app ships.
alter table household_tasks add column if not exists repeat_anchor date;
alter table household_tasks add column if not exists repeated_from uuid;

-- Runs as the person who saves the copy (not security definer): row level
-- security decides which links they can read and which they can add, so a copy
-- never carries a link they could not have added by hand.
create or replace function public.copy_repeat_links()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from household_tasks t where t.id = new.repeated_from and t.group_id = new.group_id
  ) then
    return new;
  end if;

  insert into asset_links (group_id, asset_type, asset_id, entity_type, entity_id, link_role, created_by)
  select l.group_id, l.asset_type, l.asset_id, l.entity_type, new.id, l.link_role, l.created_by
  from asset_links l
  where l.entity_type = 'household_task' and l.entity_id = new.repeated_from
    and l.group_id = new.group_id and not l.deleted;

  insert into contact_links (group_id, contact_id, entity_type, entity_id, created_by)
  select l.group_id, l.contact_id, l.entity_type, new.id, l.created_by
  from contact_links l
  where l.entity_type = 'household_task' and l.entity_id = new.repeated_from
    and l.group_id = new.group_id and not l.deleted;

  insert into document_links (document_id, group_id, entity_type, entity_id, link_role)
  select l.document_id, l.group_id, l.entity_type, new.id, l.link_role
  from document_links l
  where l.entity_type = 'household_task' and l.entity_id = new.repeated_from
    and l.group_id = new.group_id
  on conflict (document_id, entity_type, entity_id) do nothing;

  return new;
exception
  -- A link that can't be copied must not stop the to-do itself from saving.
  when insufficient_privilege or foreign_key_violation or check_violation then
    return new;
end;
$$;
revoke execute on function public.copy_repeat_links() from public, anon, authenticated;

drop trigger if exists trg_household_tasks_copy_repeat_links on household_tasks;
create trigger trg_household_tasks_copy_repeat_links
  after insert on household_tasks
  for each row when (new.repeated_from is not null)
  execute function public.copy_repeat_links();
