-- HOUP-920: comments come in live while a comment list is open (pick page
-- "Sending a comment", arrive=A). Adds the comment tables to the realtime
-- publication. Additive: code that predates it never subscribes, and RLS on
-- each table still decides which rows a member receives.
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['household_task_comments', 'cost_item_comments', 'setup_item_comments', 'insurance_policy_comments'] loop
      if exists (select 1 from pg_tables where schemaname = 'public' and tablename = t)
        and not exists (
          select 1 from pg_publication_tables
          where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
        ) then
        execute format('alter publication supabase_realtime add table %I', t);
      end if;
    end loop;
  end if;
end $$;
