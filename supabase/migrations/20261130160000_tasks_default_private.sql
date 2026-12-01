-- New to-dos can start as "Just me" (private). A person chooses it in
-- Settings > Tasks > Task defaults. Additive: a new column with a default,
-- so app code that predates it keeps working, and apps only show the choice
-- once the server has this migration ('tasks.default-private').
alter table public.user_settings
  add column if not exists tasks_default_private boolean not null default false;
