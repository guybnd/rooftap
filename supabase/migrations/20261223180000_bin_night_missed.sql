-- Bin night: the push goes out once per collection, but it can fail for one
-- person of the household. `missed` holds the people who are still owed it, so
-- notify-bin-night tries only them on its next run. Server-only, like the
-- table. An older function ignores the column.
alter table public.bin_night_pushes add column if not exists missed uuid[] not null default '{}';

comment on column public.bin_night_pushes.missed is
  'The people a failed send kept the push from; the next run tries them again (written by notify-bin-night only).';
