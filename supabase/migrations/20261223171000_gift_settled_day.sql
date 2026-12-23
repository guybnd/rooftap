-- Occasions: the day a gift was bought or booked, so a birthday starts fresh
-- each year. A gift settled before the last time the day fell belongs to that
-- year and no longer counts toward the next one.
--
-- Additive: one new column that can be null. Apps that predate it never read
-- it and keep counting every gift, as before. The trigger fills the day in, so
-- the apps and the Assistant only write `status`.

alter table public.gift_ideas
  add column if not exists settled_on date;

create or replace function public.gift_ideas_settled_day()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status not in ('bought', 'booked') then
    new.settled_on := null;
  elsif new.settled_on is null then
    -- Today where the person is.
    new.settled_on := public.person_day(coalesce(auth.uid(), new.created_by));
  end if;
  return new;
end;
$$;

revoke execute on function public.gift_ideas_settled_day() from public, anon, authenticated;

-- Gifts settled before this: the day they last changed is the closest known.
update public.gift_ideas
  set settled_on = (updated_at at time zone 'UTC')::date
  where status in ('bought', 'booked') and settled_on is null;

drop trigger if exists trg_gift_ideas_settled_day on public.gift_ideas;
create trigger trg_gift_ideas_settled_day
  before insert or update on public.gift_ideas
  for each row execute function public.gift_ideas_settled_day();
