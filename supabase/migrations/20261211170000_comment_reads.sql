-- HOUP-893 (row comments, unread B): a comment is new for you until you open
-- that item's comments. One row per person and item holds when they last
-- opened them. Additive: a new table and a new function; older apps never read
-- them (server feature comments.reads gates the app).

create table if not exists public.comment_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_table text not null check (entity_table in ('household_task_comments', 'cost_item_comments', 'setup_item_comments')),
  entity_id uuid not null,
  last_read_at timestamptz not null default now(),
  primary key (user_id, entity_table, entity_id)
);

grant select, insert, update, delete on public.comment_reads to anon, authenticated, service_role;

alter table public.comment_reads enable row level security;

-- Your read marks are yours alone.
create policy "People read their own comment marks"
  on public.comment_reads for select
  using (user_id = auth.uid());
create policy "People write their own comment marks"
  on public.comment_reads for insert
  with check (user_id = auth.uid());
create policy "People move their own comment marks"
  on public.comment_reads for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "People clear their own comment marks"
  on public.comment_reads for delete
  using (user_id = auth.uid());

-- The mark is the server's time, never the phone's: a phone clock that runs
-- behind or ahead would leave a read comment new, or hide a new one.
create or replace function public.comment_reads_server_time()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.last_read_at := now();
  return new;
end;
$$;

create trigger comment_reads_server_time
  before insert or update on public.comment_reads
  for each row execute function public.comment_reads_server_time();

-- The items with comments by others that you have not opened since, newest
-- first: for Home's "New comments" card and the row's pink dot. Runs as the
-- caller, so the comment and item tables' own rules decide what shows (a
-- Just me to-do of someone else never comes back). Only comments of the last
-- 30 days count, so an old thread never turns up as new.
create or replace function public.unread_comments(p_group_id uuid)
returns table (
  kind text,
  entity_id uuid,
  title text,
  is_private boolean,
  owner_id uuid,
  last_comment_id uuid,
  last_user_id uuid,
  last_content text,
  last_at timestamptz,
  unread_count bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  with recent as (
    select 'task'::text as kind, c.household_task_id as entity_id, t.title as title,
           coalesce(t.private, false) as is_private, t.assigned_to as owner_id,
           c.id, c.user_id, c.content, c.created_at, 'household_task_comments'::text as tbl
      from household_task_comments c
      join household_tasks t on t.id = c.household_task_id
     where t.group_id = p_group_id and coalesce(t.deleted, false) = false
    union all
    select 'cost', c.cost_item_id, i.name, false, null::uuid, c.id, c.user_id, c.content, c.created_at, 'cost_item_comments'
      from cost_item_comments c
      join cost_items i on i.id = c.cost_item_id
     where i.group_id = p_group_id and coalesce(i.deleted, false) = false
    union all
    select 'setup', c.setup_item_id, i.name, coalesce(i.private, false), i.assigned_to, c.id, c.user_id, c.content, c.created_at, 'setup_item_comments'
      from setup_item_comments c
      join setup_items i on i.id = c.setup_item_id
     where i.group_id = p_group_id and coalesce(i.deleted, false) = false
  ),
  unread as (
    select r.*
      from recent r
      left join comment_reads m
        on m.user_id = auth.uid() and m.entity_table = r.tbl and m.entity_id = r.entity_id
     where r.user_id <> auth.uid()
       and r.created_at > now() - interval '30 days'
       and (m.last_read_at is null or r.created_at > m.last_read_at)
  )
  select distinct on (u.kind, u.entity_id)
         u.kind, u.entity_id, u.title, u.is_private, u.owner_id, u.id, u.user_id, u.content, u.created_at,
         count(*) over (partition by u.kind, u.entity_id)
    from unread u
   order by u.kind, u.entity_id, u.created_at desc;
$$;

grant execute on function public.unread_comments(uuid) to authenticated, service_role;
