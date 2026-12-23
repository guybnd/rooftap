-- Shopper: a push when a watched price drops to its target. It goes to the
-- person who set the target, once each time the price gets there.
--
-- shopper_wants gains who set the target and the price they were last told
-- about (empty again once the price is back above the target). user_settings
-- gains the switch, on by default.
--
-- Additive: new columns that apps from before this never read or write. The
-- trigger fills in who set the target, so an app only writes `target_cents`,
-- and it keeps both columns out of reach of the apps.

alter table public.shopper_wants
  add column if not exists target_set_by uuid references auth.users(id) on delete set null,
  add column if not exists target_notified_cents integer;

alter table public.user_settings
  add column if not exists price_alerts boolean not null default true;

create or replace function public.shopper_wants_target_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  person uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.target_notified_cents := null;
    if new.target_cents is null then
      new.target_set_by := null;
    else
      new.target_set_by := coalesce(person, new.target_set_by, new.created_by);
    end if;
  elsif new.target_cents is distinct from old.target_cents then
    -- A target the price already meets counts as told: the person sees it as they set it.
    new.target_notified_cents := case when new.best_cents <= new.target_cents then new.best_cents end;
    if new.target_cents is null then
      new.target_set_by := null;
    else
      -- The server has no signed-in person: it names one itself.
      new.target_set_by := coalesce(person, new.target_set_by, new.created_by);
    end if;
  elsif person is not null then
    new.target_set_by := old.target_set_by;
    new.target_notified_cents := old.target_notified_cents;
  end if;
  return new;
end;
$$;

revoke execute on function public.shopper_wants_target_owner() from public, anon, authenticated;

-- Targets set before this belong to whoever added the item. One the price has
-- already reached counts as told, so nobody gets a push for old news.
update public.shopper_wants
  set target_set_by = created_by,
      target_notified_cents = case when best_cents <= target_cents then best_cents end
  where target_cents is not null and target_set_by is null;

drop trigger if exists trg_shopper_wants_target_owner on public.shopper_wants;
create trigger trg_shopper_wants_target_owner
  before insert or update on public.shopper_wants
  for each row execute function public.shopper_wants_target_owner();
