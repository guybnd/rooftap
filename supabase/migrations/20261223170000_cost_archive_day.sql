-- Costs: the day a cost was archived, so it leaves the months after that day
-- and keeps the ones before it.
--
-- Additive: one new column that can be null. Apps that predate it never read
-- it and still leave an archived cost out of every month.
--
-- The trigger fills the day in, so every writer gets it: the apps, the
-- Assistant, the insurance switch and an older app that only knows `archived`.

alter table public.cost_items
  add column if not exists archived_on date;

create or replace function public.cost_items_archive_day()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not new.archived then
    new.archived_on := null;
  elsif new.archived_on is null then
    -- Today where the person is. A change with no person behind it is on the household's own clock.
    new.archived_on := public.person_day(coalesce(
      auth.uid(),
      (select g.created_by from public.groups g where g.id = new.group_id)
    ));
  end if;
  return new;
end;
$$;

revoke execute on function public.cost_items_archive_day() from public, anon, authenticated;

-- Costs archived before this: the day they last changed is the closest known.
update public.cost_items
  set archived_on = (updated_at at time zone 'UTC')::date
  where archived and archived_on is null;

drop trigger if exists trg_cost_items_archive_day on public.cost_items;
create trigger trg_cost_items_archive_day
  before insert or update on public.cost_items
  for each row execute function public.cost_items_archive_day();
