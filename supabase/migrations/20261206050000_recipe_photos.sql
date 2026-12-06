-- A picture for each recipe: shown on its row in the Recipes list and at the
-- top of the recipe. People take or upload one, or the Assistant copies the
-- picture of a recipe it saved from a web page.
--
-- Additive and safe ahead of code: one new nullable column that older code
-- never reads or writes, and a new private bucket. Paths are
-- <group_id>/<recipe_id>-<random>.<ext>; household members can read, add and
-- remove their household's pictures, and the apps show them through signed
-- links. The Assistant writes with the service role.

alter table public.recipes add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'recipe-photos',
  'recipe-photos',
  false,
  10485760,                                     -- 10 MB; the apps shrink a picture before it uploads
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "Household members can add recipe photos" on storage.objects;
drop policy if exists "Household members can view recipe photos" on storage.objects;
drop policy if exists "Household members can replace recipe photos" on storage.objects;
drop policy if exists "Household members can remove recipe photos" on storage.objects;

create policy "Household members can add recipe photos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'recipe-photos'
    and is_group_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Household members can view recipe photos"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'recipe-photos'
    and is_group_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Household members can replace recipe photos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'recipe-photos'
    and is_group_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Household members can remove recipe photos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'recipe-photos'
    and is_group_member(((storage.foldername(name))[1])::uuid)
  );
