-- Two limits that hold under many calls at once (HOUP-858).
--
-- 1. A household's document space is held in one step when an upload starts,
--    so ten uploads started together can't all pass the same check.
-- 2. Address, map, travel and weather lookups are counted per person, so one
--    account can't use up the server's allowance with the services behind them.
--
-- Additive: two new tables and three functions that older code never calls.

create table if not exists public.document_upload_holds (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  bytes bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists document_upload_holds_group on public.document_upload_holds (group_id, created_at);
alter table public.document_upload_holds enable row level security;
-- No policies: only the server uses it.
grant select, insert, update, delete on public.document_upload_holds to service_role;
grant usage, select on sequence public.document_upload_holds_id_seq to service_role;

-- True when the household has room for p_bytes, which are then held for as
-- long as the upload link lives. A finished upload has its document by then,
-- so documents saved since the oldest live hold are not counted twice.
create or replace function public.hold_document_bytes(p_group_id uuid, p_bytes bigint, p_limit bigint)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_since timestamptz := now() - interval '15 minutes';
  v_used bigint := 0;
  v_held bigint := 0;
  v_landed bigint := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('document_upload_holds:' || p_group_id::text, 0));
  delete from document_upload_holds where group_id = p_group_id and created_at < v_since;

  v_used := group_document_bytes(p_group_id);
  select coalesce(sum(bytes), 0), coalesce(min(created_at), now()) into v_held, v_since
    from document_upload_holds where group_id = p_group_id;
  select coalesce(sum(size_bytes), 0) into v_landed
    from documents where group_id = p_group_id and not deleted and created_at >= v_since;

  if v_used + greatest(0, v_held - v_landed) + p_bytes > p_limit then
    return false;
  end if;
  insert into document_upload_holds (group_id, bytes) values (p_group_id, p_bytes);
  return true;
end;
$$;
revoke all on function public.hold_document_bytes(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.hold_document_bytes(uuid, bigint, bigint) to service_role;

-- One row per person per kind of call per window: a minute and a day.
create table if not exists public.user_call_counts (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  day date not null,
  day_count integer not null default 0,
  minute timestamptz not null,
  minute_count integer not null default 0,
  primary key (user_id, kind)
);
alter table public.user_call_counts enable row level security;
-- No policies: only the server uses it.
grant select, insert, update, delete on public.user_call_counts to service_role;

-- Counts p_calls for the person and says whether both windows still allow
-- them. A refused call isn't counted, so waiting a minute always helps.
create or replace function public.user_call_hit(p_user_id uuid, p_kind text, p_per_minute integer, p_per_day integer, p_calls integer default 1)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_minute timestamptz := date_trunc('minute', now());
  c user_call_counts%rowtype;
begin
  insert into user_call_counts (user_id, kind, day, minute) values (p_user_id, p_kind, v_day, v_minute)
    on conflict (user_id, kind) do nothing;
  select * into c from user_call_counts where user_id = p_user_id and kind = p_kind for update;
  if c.day <> v_day then c.day_count := 0; end if;
  if c.minute <> v_minute then c.minute_count := 0; end if;
  if c.day_count + p_calls > p_per_day or c.minute_count + p_calls > p_per_minute then
    return false;
  end if;
  update user_call_counts
    set day = v_day, day_count = c.day_count + p_calls, minute = v_minute, minute_count = c.minute_count + p_calls
    where user_id = p_user_id and kind = p_kind;
  return true;
end;
$$;
revoke all on function public.user_call_hit(uuid, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.user_call_hit(uuid, text, integer, integer, integer) to service_role;
