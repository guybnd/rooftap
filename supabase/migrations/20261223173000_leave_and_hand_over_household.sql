-- A member can leave a home and start one of their own, and an owner can make
-- someone else the owner. Before this the only way out was joining another
-- home or deleting the account, and nobody could pass a home on.
--
-- Leaving goes through enter_household() like every other change of home, so
-- the person's "Just me" rows, files, bank feed and devices come along and
-- what they shared stays with the people still there.
--
-- Whoever leaves or is removed knows the home's invite link, so it ends with
-- their membership: the owner makes a new one for the next person.
--
-- Additive: two new functions, nothing calls them before the apps that do, and
-- a trigger that apps from before it need not know.

/**
 * Leaves a home others stay in, for a new one of the caller's own. The new
 * home starts with the same tiles, region and currency, so what comes along
 * still shows and reads the same. Returns its id. Raises owner_must_hand_over
 * for an owner, and nobody_else_here for someone who lives alone.
 */
create or replace function public.leave_household(p_name text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  old groups%rowtype;
  fresh uuid;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if is_demo_person(me) then
    raise exception 'The demo account can''t do this.' using errcode = '42501';
  end if;

  -- The same locks in the same order as enter_household(), before looking at
  -- who is there: somebody may be handing the home over right now.
  perform 1 from groups g
  where g.id in (select m.group_id from group_members m where m.user_id = me)
  order by g.id for update;

  if exists (
    select 1 from group_members mine
    join group_members other on other.group_id = mine.group_id and other.user_id <> me
    where mine.user_id = me and mine.role = 'owner'
  ) then
    raise exception 'owner_must_hand_over' using errcode = 'P0001';
  end if;

  -- The home the apps show: the one joined last.
  select g.* into old from group_members m join groups g on g.id = m.group_id
  where m.user_id = me order by m.joined_at desc, m.group_id limit 1;
  if not found or not exists (select 1 from group_members m where m.group_id = old.id and m.user_id <> me) then
    raise exception 'nobody_else_here' using errcode = 'P0001';
  end if;

  insert into groups (name, created_by, region, currency)
  values (coalesce(nullif(left(btrim(p_name), 100), ''), 'My Group'), me, old.region, old.currency)
  returning id into fresh;
  insert into group_modules (group_id, module_id, enabled, updated_by)
  select fresh, gm.module_id, gm.enabled, me from group_modules gm where gm.group_id = old.id;
  insert into group_members (group_id, user_id, role) values (fresh, me, 'owner');
  perform enter_household(me, fresh, true);
  return fresh;
end;
$$;

/** Makes another member of the caller's home its owner. The caller becomes a member: a home has one owner. */
create or replace function public.make_household_owner(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  home uuid;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if is_demo_person(me) then
    raise exception 'The demo account can''t do this.' using errcode = '42501';
  end if;

  perform 1 from groups g
  where g.id in (select m.group_id from group_members m where m.user_id = me)
  order by g.id for update;

  select mine.group_id into home from group_members mine
  join group_members theirs on theirs.group_id = mine.group_id and theirs.user_id = p_user
  where mine.user_id = me and mine.role = 'owner' and p_user <> me
  order by mine.joined_at desc, mine.group_id limit 1;
  if not found then
    raise exception 'Only the owner can hand a home over, to someone in it' using errcode = '42501';
  end if;

  update group_members set role = case when user_id = p_user then 'owner' else 'member' end
  where group_id = home and role <> case when user_id = p_user then 'owner' else 'member' end;
end;
$$;

revoke all on function public.leave_household(text) from public, anon;
revoke all on function public.make_household_owner(uuid) from public, anon;
grant execute on function public.leave_household(text) to authenticated;
grant execute on function public.make_household_owner(uuid) to authenticated;

create or replace function public.end_invite_link_of_leaver()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from household_invite_links where group_id = old.group_id;
  return null;
end;
$$;

revoke execute on function public.end_invite_link_of_leaver() from public, anon, authenticated;

drop trigger if exists trg_end_invite_link_of_leaver on public.group_members;
create trigger trg_end_invite_link_of_leaver
  after delete on public.group_members
  for each row execute function public.end_invite_link_of_leaver();
