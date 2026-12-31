-- Calories and protein on recipes.
--
-- `nutrition` holds the numbers for one serving: kcal, protein, carbs and fat
-- in grams, and where they came from (the recipe's page, an estimate from the
-- ingredients, or a person; packages/core/src/modules/recipes/nutrition.ts).
--
-- Additive and safe ahead of code: a new nullable column on an existing
-- table, which nothing writes until the app knows the server has it
-- (`recipes.nutrition` in server-features.ts).

alter table recipes add column if not exists nutrition jsonb;
