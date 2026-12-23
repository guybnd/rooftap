-- A deleted recipe leaves its groceries on the list (HOUP-1146). They keep the
-- note that says what they were for, without the link to a recipe that is gone,
-- so the note shows as plain text and not as a button that opens nothing.
--
-- In the database, so it holds for the app, an older app and the Assistant.
-- It runs as the owner: a member's own "Just me" groceries are cleaned up too.
create or replace function public.deleted_recipe_leaves_groceries()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update grocery_items set recipe_source_id = null
  where group_id = old.group_id and recipe_source_id = old.id;
  return null;
end;
$$;

revoke execute on function public.deleted_recipe_leaves_groceries() from public, anon, authenticated;

drop trigger if exists trg_deleted_recipe_leaves_groceries on public.recipes;
create trigger trg_deleted_recipe_leaves_groceries
  after update of deleted on public.recipes
  for each row when (new.deleted and not old.deleted)
  execute function public.deleted_recipe_leaves_groceries();

drop trigger if exists trg_removed_recipe_leaves_groceries on public.recipes;
create trigger trg_removed_recipe_leaves_groceries
  after delete on public.recipes
  for each row execute function public.deleted_recipe_leaves_groceries();

-- The groceries of recipes deleted before today.
update grocery_items g set recipe_source_id = null
where g.recipe_source_id is not null
  and not exists (select 1 from recipes r where r.id = g.recipe_source_id and not r.deleted);
