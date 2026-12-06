-- How a recipe was added, when not by hand: 'assistant' when the Assistant
-- saved it for created_by. The Recipes list shows "From Guy's Assistant".
-- Additive and nullable: code that predates it never reads or writes it.
alter table public.recipes
  add column if not exists added_via text check (added_via in ('assistant'));
