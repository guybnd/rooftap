-- Updates and Waiting on (HOUP-837): a dated Updates list on to-dos and
-- insurance policies (to-dos reuse their comments), and a Waiting on note
-- (a contact or a typed name, and since when) on both.
--
-- Guy's security rule (Dec 11): an update or Waiting on note is seen only by
-- people who can see the item it hangs on. The comment policies read the
-- parent row under the caller's own row-level security, so a "Just me" to-do
-- or policy keeps its updates private. A Waiting on contact must be in the
-- same household, and a "Just me" contact only goes on its owner's private
-- item, so its name never shows to anyone else.
--
-- Additive and safe ahead of code: new nullable columns, a new table, a
-- group_id column filled from the parent, and two triggers. The app gates the
-- surfaces on this migration ('household.waiting-on' in server-features.ts).

-- Waiting on, on to-dos and policies.
alter table household_tasks add column if not exists waiting_on_contact_id uuid;
alter table household_tasks add column if not exists waiting_on_name text;
alter table household_tasks add column if not exists waiting_since timestamptz;
alter table insurance_policies add column if not exists waiting_on_contact_id uuid;
alter table insurance_policies add column if not exists waiting_on_name text;
alter table insurance_policies add column if not exists waiting_since timestamptz;

-- A Waiting on contact must be in the item's household; a "Just me" contact
-- only on a private item of the contact's owner (otherwise, as when such an
-- item is shared later, the contact is dropped). A contact that has not
-- synced yet is let through (devices may save the item first).
create or replace function public.check_waiting_contact()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c record;
  owner uuid;
begin
  if new.waiting_on_contact_id is null then
    return new;
  end if;
  select group_id, private, created_by into c from contacts where id = new.waiting_on_contact_id;
  if not found then
    return new;
  end if;
  if c.group_id <> new.group_id then
    raise exception 'waiting contact is in another household' using errcode = '42501';
  end if;
  if c.private then
    owner := (to_jsonb(new) ->> case when tg_table_name = 'household_tasks' then 'assigned_to' else 'created_by' end)::uuid;
    if not new.private or owner is distinct from c.created_by then
      -- Drop the contact rather than refuse: the apps write a whole row as an
      -- upsert (a BEFORE INSERT), so a refusal would lose the rest of the
      -- edit (who it is for, the title) and a device would keep retrying it.
      -- The apps and the tools never offer such a pick.
      new.waiting_on_contact_id := null;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.check_waiting_contact() from public, anon, authenticated;

drop trigger if exists trg_household_tasks_waiting_contact on household_tasks;
create trigger trg_household_tasks_waiting_contact
  before insert or update of waiting_on_contact_id, private, assigned_to on household_tasks
  for each row execute function public.check_waiting_contact();

drop trigger if exists trg_insurance_policies_waiting_contact on insurance_policies;
create trigger trg_insurance_policies_waiting_contact
  before insert or update of waiting_on_contact_id, private, created_by on insurance_policies
  for each row execute function public.check_waiting_contact();

-- To-do comments get their household, so the Assistant's tools can scope them.
alter table household_task_comments add column if not exists group_id uuid references groups(id) on delete cascade;
update household_task_comments c
  set group_id = t.group_id
  from household_tasks t
  where t.id = c.household_task_id and c.group_id is null;
create index if not exists idx_household_task_comments_group on household_task_comments(group_id);

-- Updates on a policy: the same shape as household_task_comments.
create table if not exists insurance_policy_comments (
  id uuid primary key default gen_random_uuid(),
  insurance_policy_id uuid not null references insurance_policies(id) on delete cascade,
  group_id uuid references groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.insurance_policy_comments to anon, authenticated, service_role;
create index if not exists idx_insurance_policy_comments_policy on insurance_policy_comments(insurance_policy_id);
create index if not exists idx_insurance_policy_comments_group on insurance_policy_comments(group_id);

alter table insurance_policy_comments enable row level security;

-- The subquery runs under the caller's policies on insurance_policies, so
-- someone else's "Just me" policy shows no updates. Each member writes,
-- changes and deletes only their own updates.
drop policy if exists "Members who see the policy read its updates" on insurance_policy_comments;
create policy "Members who see the policy read its updates"
  on insurance_policy_comments for select
  using (exists (
    select 1 from insurance_policies p
    where p.id = insurance_policy_comments.insurance_policy_id
      and is_group_member(p.group_id)
  ));
drop policy if exists "Members who see the policy add their own updates" on insurance_policy_comments;
create policy "Members who see the policy add their own updates"
  on insurance_policy_comments for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from insurance_policies p
      where p.id = insurance_policy_comments.insurance_policy_id
        and is_group_member(p.group_id)
    )
  );
drop policy if exists "Members change only their own policy updates" on insurance_policy_comments;
create policy "Members change only their own policy updates"
  on insurance_policy_comments for update
  using (user_id = auth.uid())
  -- The new parent must be one the member sees too, so an update cannot
  -- be moved onto another household's item.
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from insurance_policies p
      where p.id = insurance_policy_comments.insurance_policy_id
        and is_group_member(p.group_id)
    )
  );
drop policy if exists "Members delete only their own policy updates" on insurance_policy_comments;
create policy "Members delete only their own policy updates"
  on insurance_policy_comments for delete
  using (user_id = auth.uid());

-- To-do updates get the same split: anyone who sees the to-do reads them,
-- and each member writes, changes and deletes only their own. (The old
-- single policy let a member post or delete in someone else's name.)
drop policy if exists "Group members can manage household task comments" on household_task_comments;
drop policy if exists "Members who see the to-do read its updates" on household_task_comments;
create policy "Members who see the to-do read its updates"
  on household_task_comments for select
  using (exists (
    select 1 from household_tasks t
    where t.id = household_task_comments.household_task_id
      and is_group_member(t.group_id)
  ));
drop policy if exists "Members who see the to-do add their own updates" on household_task_comments;
create policy "Members who see the to-do add their own updates"
  on household_task_comments for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from household_tasks t
      where t.id = household_task_comments.household_task_id
        and is_group_member(t.group_id)
    )
  );
drop policy if exists "Members change only their own to-do updates" on household_task_comments;
create policy "Members change only their own to-do updates"
  on household_task_comments for update
  using (user_id = auth.uid())
  -- The new parent must be one the member sees too, so an update cannot
  -- be moved onto another household's item.
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from household_tasks t
      where t.id = household_task_comments.household_task_id
        and is_group_member(t.group_id)
    )
  );
drop policy if exists "Members delete only their own to-do updates" on household_task_comments;
create policy "Members delete only their own to-do updates"
  on household_task_comments for delete
  using (user_id = auth.uid());

-- Fill a comment's household from its parent.
create or replace function public.comment_group_from_parent()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_table_name = 'household_task_comments' then
    select group_id into new.group_id from household_tasks where id = new.household_task_id;
  else
    select group_id into new.group_id from insurance_policies where id = new.insurance_policy_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.comment_group_from_parent() from public, anon, authenticated;

drop trigger if exists trg_household_task_comments_group on household_task_comments;
create trigger trg_household_task_comments_group
  before insert or update of household_task_id on household_task_comments
  for each row execute function public.comment_group_from_parent();

drop trigger if exists trg_insurance_policy_comments_group on insurance_policy_comments;
create trigger trg_insurance_policy_comments_group
  before insert or update of insurance_policy_id on insurance_policy_comments
  for each row execute function public.comment_group_from_parent();

-- Tags in policy updates (HOUP-876 on the new table): the same nullable
-- mentions column and push trigger the other comment tables got in
-- 20261211130000_comment_mentions. Inserts are already in the writer's own
-- name (the insert policy above).
alter table public.insurance_policy_comments add column if not exists mentions uuid[];
drop trigger if exists trg_notify_item_comment on public.insurance_policy_comments;
create trigger trg_notify_item_comment
  after insert on public.insurance_policy_comments
  for each row
  execute function public.tg_notify_item_comment();
