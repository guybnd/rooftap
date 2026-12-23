-- Two rules the database keeps, whatever app or older version writes a row.
--
-- 1. A gift idea is kept from everyone its occasion is kept from (core
--    ideaKeptFrom). An idea under a surprise party used to be kept only from
--    the person it was for, so with no person set it showed up in Shopper and
--    Costs for the one being surprised. The database also reaches ideas the
--    person hiding the occasion can't see themselves.
-- 2. A deleted viewing leaves a connected Google Calendar. The app deletes
--    viewings softly, and the push trigger only watched the hard delete.
--
-- Additive and safe before the matching app and functions ship: rows only
-- ever get hidden from more people, and an older calendar-push treats a
-- deleted viewing's update as an ordinary one, as it did.

-- Who an idea is kept from: everyone chosen for it, then everyone its
-- occasion is kept from. Never the person saving it, nor whoever added it.
create or replace function public.keep_gift_idea_with_occasion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.hidden_from := coalesce(new.hidden_from, '{}') || coalesce((
    select array_agg(who)
      from occasions o, unnest(o.hidden_from) as who
      -- While a household moves, the two can be in different ones for a moment.
      where o.id = new.occasion_id and o.group_id = new.group_id
        and who is distinct from auth.uid() and who is distinct from new.created_by
        and who <> all(coalesce(new.hidden_from, '{}'))
  ), '{}');
  return new;
end;
$$;

drop trigger if exists gift_ideas_keep_with_occasion on public.gift_ideas;
create trigger gift_ideas_keep_with_occasion
  before insert or update of occasion_id, hidden_from on public.gift_ideas
  for each row execute function public.keep_gift_idea_with_occasion();

-- The idea's Shopper watch is kept from the same people, and its Budget line
-- stops naming it. Costs can't hide a line, so it says "Gift", as it does for
-- an idea that was kept from the start.
create or replace function public.keep_gift_links_with_idea()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update shopper_wants w
    set hidden_from = w.hidden_from || array(select who from unnest(new.hidden_from) as who where who <> all(w.hidden_from))
    where w.id = new.shopper_want_id and w.group_id = new.group_id and not (w.hidden_from @> new.hidden_from);
  update cost_items c
    set name = 'Gift'
    where c.id = new.cost_item_id and c.group_id = new.group_id and c.name = new.title;
  return null;
end;
$$;

drop trigger if exists gift_ideas_keep_links on public.gift_ideas;
create trigger gift_ideas_keep_links
  after update of hidden_from, occasion_id on public.gift_ideas
  for each row
  when (not new.deleted and not (old.hidden_from @> new.hidden_from))
  execute function public.keep_gift_links_with_idea();

-- A new idea can arrive with its links already made and kept from fewer people.
drop trigger if exists gift_ideas_keep_links_new on public.gift_ideas;
create trigger gift_ideas_keep_links_new
  after insert on public.gift_ideas
  for each row
  when (not new.deleted and new.hidden_from <> '{}')
  execute function public.keep_gift_links_with_idea();

-- Keeping an occasion from someone keeps the ideas already under it from them.
create or replace function public.keep_gift_ideas_with_occasion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update gift_ideas i
    set hidden_from = i.hidden_from
    where i.occasion_id = new.id and i.group_id = new.group_id and not i.deleted
      and not (i.hidden_from || i.created_by @> new.hidden_from);
  return null;
end;
$$;

drop trigger if exists occasions_keep_ideas on public.occasions;
create trigger occasions_keep_ideas
  after update of hidden_from on public.occasions
  for each row
  when (not (old.hidden_from @> new.hidden_from))
  execute function public.keep_gift_ideas_with_occasion();

revoke execute on function public.keep_gift_idea_with_occasion() from public, anon, authenticated;
revoke execute on function public.keep_gift_links_with_idea() from public, anon, authenticated;
revoke execute on function public.keep_gift_ideas_with_occasion() from public, anon, authenticated;

-- Ideas already under a kept occasion.
update public.gift_ideas i
  set hidden_from = i.hidden_from
  from public.occasions o
  where o.id = i.occasion_id and o.group_id = i.group_id and not i.deleted and not o.deleted
    and not (i.hidden_from || i.created_by @> o.hidden_from);

-- Viewings: the push runs when one is deleted, or put back.
drop trigger if exists trg_calendar_push_appointment_upd on public.appointments;
create trigger trg_calendar_push_appointment_upd
  after update on public.appointments
  for each row
  when (
    old.apartment_id is distinct from new.apartment_id
    or old.scheduled_at is distinct from new.scheduled_at
    or old.notes is distinct from new.notes
    or old.deleted is distinct from new.deleted
  )
  execute function public.tg_calendar_push_appointment();
