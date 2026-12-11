-- HOUP-876: tag people in comments.
--
-- A comment can tag people with "@Name". The ids of the people it tags go in
-- a new `mentions` column on each comment table, and the comment push sends
-- each of them "<who> tagged you". The push checks again that each tagged
-- person is in the household and can see the item, so a made-up id reaches
-- nobody.
--
-- To-do comments keep their trigger (notify-task-comment), which now also
-- sends the tag pushes. Cost line and setup item comments had no push; they
-- get one trigger that calls notify-comment, which only sends tag pushes.
--
-- Additive and tolerant of older code: a nullable column that older apps never
-- write, and pushes that only go out for comments that tag someone. Until the
-- notify-comment function is deployed, the new trigger's call fails quietly,
-- as notify_edge_function's calls do.

alter table public.household_task_comments add column if not exists mentions uuid[];
alter table public.cost_item_comments add column if not exists mentions uuid[];
alter table public.setup_item_comments add column if not exists mentions uuid[];

create or replace function public.tg_notify_item_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.mentions is null or cardinality(new.mentions) = 0 then
    return new;
  end if;
  perform public.notify_edge_function(
    'notify-comment',
    jsonb_build_object('type', 'INSERT', 'table', tg_table_name, 'record', to_jsonb(new))
  );
  return new;
end;
$$;
revoke execute on function public.tg_notify_item_comment() from public, anon, authenticated;

drop trigger if exists trg_notify_item_comment on public.cost_item_comments;
create trigger trg_notify_item_comment
  after insert on public.cost_item_comments
  for each row
  execute function public.tg_notify_item_comment();

drop trigger if exists trg_notify_item_comment on public.setup_item_comments;
create trigger trg_notify_item_comment
  after insert on public.setup_item_comments
  for each row
  execute function public.tg_notify_item_comment();

-- A comment is posted in its writer's own name. The old policies only checked
-- that the writer is in the household, so a member could post as someone
-- else, and a tag push would then name the wrong person. Apps always send the
-- signed-in person's id, and the Assistant posts with the service role, which
-- RLS does not apply to, so this breaks no caller.
drop policy if exists "Comments are posted as yourself" on public.household_task_comments;
create policy "Comments are posted as yourself"
  on public.household_task_comments as restrictive for insert
  with check (user_id = auth.uid());
drop policy if exists "Comments are posted as yourself" on public.cost_item_comments;
create policy "Comments are posted as yourself"
  on public.cost_item_comments as restrictive for insert
  with check (user_id = auth.uid());
drop policy if exists "Comments are posted as yourself" on public.setup_item_comments;
create policy "Comments are posted as yourself"
  on public.setup_item_comments as restrictive for insert
  with check (user_id = auth.uid());
