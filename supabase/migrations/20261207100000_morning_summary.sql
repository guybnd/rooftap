-- Morning summary push: each person gets what is on today at their own time
-- (supabase/functions/notify-morning-summary). On by default for everyone with
-- notifications on a device.
--
-- user_settings gains four columns: the switch, the time ("HH:MM" in the
-- person's time zone), whether quiet days still get a short push, and whether
-- the Assistant writes it (Plus households and self-hosted servers only; the
-- web app checks). morning_summary_pushes is server-only: one row per person
-- per local day, so a day is pushed once.
--
-- Additive and safe ahead of code: new columns with defaults, a new table and
-- a cron job for the new function (until it deploys, the job's call fails
-- quietly, as notify_edge_function's do). The settings rows are gated on this
-- migration in server-features.ts.

alter table user_settings add column if not exists morning_summary boolean not null default true;
alter table user_settings add column if not exists morning_summary_at text not null default '07:30'
  check (morning_summary_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
alter table user_settings add column if not exists morning_summary_quiet boolean not null default true;
alter table user_settings add column if not exists morning_summary_ai boolean not null default true;

create table if not exists public.morning_summary_pushes (
  user_id uuid not null references auth.users(id) on delete cascade,
  local_date date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, local_date)
);
-- Only the server reads or writes it: no policies, and no grant to anon or authenticated.
grant select, insert, update, delete on public.morning_summary_pushes to service_role;
alter table public.morning_summary_pushes enable row level security;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'notify-morning-summary') then
    perform cron.unschedule('notify-morning-summary');
  end if;
  perform cron.schedule(
    'notify-morning-summary',
    '*/15 * * * *',
    $cron$ select public.notify_edge_function('notify-morning-summary', '{}'::jsonb) $cron$
  );
  -- Old rows are only there to stop a second push the same day.
  if exists (select 1 from cron.job where jobname = 'morning-summary-prune') then
    perform cron.unschedule('morning-summary-prune');
  end if;
  perform cron.schedule(
    'morning-summary-prune',
    '17 3 * * *',
    $cron$ delete from public.morning_summary_pushes where local_date < current_date - 7 $cron$
  );
exception when others then
  raise notice 'pg_cron not available; schedule notify-morning-summary manually. (%)', sqlerrm;
end $$;
