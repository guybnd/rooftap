-- HOUP-851: "Just me" files. A document or a cost receipt can be private to
-- the person who uploaded it. Only that person can list, open, change or
-- delete it: housemates, search, Home and the household chat never see it.
--
-- Additive and safe before the app code ships: both columns default to false,
-- so every existing file stays shared and older apps keep working.

alter table documents add column if not exists private boolean not null default false;
alter table cost_documents add column if not exists private boolean not null default false;

-- ── documents ────────────────────────────────────────────────────────────────
drop policy if exists "Group members can view documents" on documents;
create policy "Group members can view documents"
  on documents for select
  using (is_group_member(group_id) and (not private or uploaded_by = auth.uid()));

-- Only the uploader can make a file "Just me" (with check), and a private
-- file can be changed only by its uploader (using).
drop policy if exists "Group members can update documents" on documents;
create policy "Group members can update documents"
  on documents for update
  using (is_group_member(group_id) and (not private or uploaded_by = auth.uid()))
  with check (is_group_member(group_id) and (not private or uploaded_by = auth.uid()));

drop policy if exists "Group members can add documents" on documents;
create policy "Group members can add documents"
  on documents for insert
  with check (is_group_member(group_id) and uploaded_by = auth.uid());

drop policy if exists "Uploader or group owner can delete documents" on documents;
create policy "Uploader or group owner can delete documents"
  on documents for delete
  using (
    is_group_member(group_id)
    and (not private or uploaded_by = auth.uid())
    and (
      uploaded_by = auth.uid()
      or exists (
        select 1 from group_members
        where group_members.group_id = documents.group_id
        and group_members.user_id = auth.uid()
        and group_members.role = 'owner'
      )
    )
  );

-- ── cost_documents (receipts from before Documents) ─────────────────────────
drop policy if exists "Group members can manage cost documents" on cost_documents;
create policy "Group members can manage cost documents"
  on cost_documents for all
  using (
    (not cost_documents.private or cost_documents.uploaded_by = auth.uid())
    and exists (
      select 1 from cost_items
      where cost_items.id = cost_documents.cost_item_id
      and is_group_member(cost_items.group_id)
    )
  )
  with check (
    (not cost_documents.private or cost_documents.uploaded_by = auth.uid())
    and exists (
      select 1 from cost_items
      where cost_items.id = cost_documents.cost_item_id
      and is_group_member(cost_items.group_id)
    )
  );

-- ── A link to someone's Just me file hides with the file ────────────────────
-- Same policy as 20261211050000, plus: the document must be one the person
-- asking can see (the select below runs under their own row rules).
drop policy if exists "Group members can manage document links" on document_links;
create policy "Group members can manage document links"
  on document_links for all
  using (
    exists (select 1 from documents d where d.id = document_id)
    and (
      is_group_member(group_id)
      and case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'event' then exists (select 1 from events i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'setup_item' then exists (select 1 from setup_items i where i.id = entity_id and i.group_id = document_links.group_id)
        when 'cost_item' then true
        when 'grocery_session' then true
        when 'recipe' then true
        else false
      end
      -- An item still on its way from a device: the link shows (it reveals
      -- nothing), and hides itself if the item turns out to be someone's private one.
      or (is_group_member(group_id) and document_link_item_place(entity_type, entity_id, group_id) = 'missing')
    )
  )
  with check (
    is_group_member(group_id)
    and exists (select 1 from documents d where d.id = document_id and d.group_id = document_links.group_id)
    and case document_link_item_place(entity_type, entity_id, group_id)
      when 'missing' then entity_type in ('household_task', 'insurance_policy', 'event', 'setup_item', 'cost_item', 'grocery_session', 'recipe')
      when 'same' then case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id)
        when 'event' then exists (select 1 from events i where i.id = entity_id)
        when 'setup_item' then exists (select 1 from setup_items i where i.id = entity_id)
        else true
      end
      else false
    end
  );

-- ── Storage: a second lock for self-hosted servers ──────────────────────────
-- Apps on Supabase Storage open files with the person's own token, so the
-- bucket rules also refuse someone else's Just me file. The check reads every
-- row that names the object, including rows the person cannot see, so it runs
-- as the function's owner.
-- Only rows of the household the path belongs to count, so a row in another
-- household can never lock a file away.
create or replace function public.storage_file_is_private_to_other(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from documents d
    where d.storage_path = p_name and d.private and d.uploaded_by is distinct from auth.uid()
      and d.group_id::text = (storage.foldername(p_name))[1]
  ) or exists (
    select 1 from cost_documents c join cost_items ci on ci.id = c.cost_item_id
    where p_bucket = 'cost-documents' and c.storage_path = p_name and c.private and c.uploaded_by is distinct from auth.uid()
      and ci.group_id::text = (storage.foldername(p_name))[1]
  );
$$;
revoke execute on function public.storage_file_is_private_to_other(text, text) from public, anon;
grant execute on function public.storage_file_is_private_to_other(text, text) to authenticated, service_role;

drop policy if exists "Authenticated users can read documents" on storage.objects;
create policy "Authenticated users can read documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'documents'
    and is_group_member(((storage.foldername(name))[1])::uuid)
    and not public.storage_file_is_private_to_other(bucket_id, name)
  );

drop policy if exists "Authenticated users can delete documents" on storage.objects;
create policy "Authenticated users can delete documents"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'documents'
    and is_group_member(((storage.foldername(name))[1])::uuid)
    and not public.storage_file_is_private_to_other(bucket_id, name)
  );

drop policy if exists "Authenticated users can read cost documents" on storage.objects;
create policy "Authenticated users can read cost documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'cost-documents'
    and is_group_member(((storage.foldername(name))[1])::uuid)
    and not public.storage_file_is_private_to_other(bucket_id, name)
  );

drop policy if exists "Authenticated users can delete cost documents" on storage.objects;
create policy "Authenticated users can delete cost documents"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'cost-documents'
    and is_group_member(((storage.foldername(name))[1])::uuid)
    and not public.storage_file_is_private_to_other(bucket_id, name)
  );

create index if not exists idx_documents_private_storage_path on documents(storage_path) where private;
create index if not exists idx_cost_documents_private_storage_path on cost_documents(storage_path) where private;

-- ── Who uploaded a file never changes from the app ──────────────────────────
-- Otherwise a member could name themselves the uploader of a shared file and
-- make it "Just me", locking the household out. Server jobs (auth.uid() is
-- null) may still hand files on; account deletion does that, and a Just me
-- file is then left with its person, so it goes when their account goes.
create or replace function public.file_uploader_stays()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.uploaded_by is distinct from old.uploaded_by then
    if auth.uid() is not null then
      raise exception 'The person who uploaded a file cannot change' using errcode = '42501';
    end if;
    if old.private then
      return null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists documents_uploader_stays on documents;
create trigger documents_uploader_stays
  before update of uploaded_by on documents
  for each row execute function public.file_uploader_stays();

drop trigger if exists cost_documents_uploader_stays on cost_documents;
create trigger cost_documents_uploader_stays
  before update of uploaded_by on cost_documents
  for each row execute function public.file_uploader_stays();

-- ── A Just me document takes its older receipt rows and its reminder along ─
-- Web's cost card once wrote a cost_documents row and a documents row for one
-- upload. Making the document Just me makes those rows Just me too, on the
-- server, so a dropped connection can't leave the name showing on a cost
-- line. A file someone else's older row (or a grocery trip) also names can't
-- be made Just me: it would lock that person out of their own receipt.
create or replace function public.document_just_me_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.private and (tg_op = 'INSERT' or not old.private) then
    if exists (
      select 1 from cost_documents c join cost_items ci on ci.id = c.cost_item_id
      where c.storage_path = new.storage_path and ci.group_id = new.group_id and c.uploaded_by is distinct from new.uploaded_by
    ) or exists (
      select 1 from grocery_sessions s where s.group_id = new.group_id and s.receipt_path = new.storage_path
    ) then
      raise exception 'This file belongs to a cost line or a shop, so it stays shared' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists documents_just_me_check on documents;
create trigger documents_just_me_check
  before insert or update of private on documents
  for each row execute function public.document_just_me_check();

create or replace function public.document_just_me_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update cost_documents c set private = new.private
  from cost_items ci
  where ci.id = c.cost_item_id and ci.group_id = new.group_id
    and c.storage_path = new.storage_path and c.uploaded_by = new.uploaded_by;
  -- The reminder follows through its own trigger below; touching it runs that.
  update household_tasks t set updated_at = now()
  where t.group_id = new.group_id and t.template_key like 'doc-reminder:' || new.id::text || ':%';
  return null;
end;
$$;

drop trigger if exists documents_just_me_follow on documents;
create trigger documents_just_me_follow
  after update of private on documents
  for each row when (old.private is distinct from new.private)
  execute function public.document_just_me_follow();

-- A document's reminder ("Renew <name>") is a to-do. For a Just me document
-- it is Just me too, for its uploader, whatever the app sent.
create or replace function public.document_reminder_just_me()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  doc record;
begin
  if new.template_key is null or new.template_key not like 'doc-reminder:%' then
    return new;
  end if;
  select d.private, d.uploaded_by into doc
  from documents d
  where d.group_id = new.group_id
    and d.id::text = split_part(new.template_key, ':', 2);
  if found and doc.private then
    new.private := true;
    new.assigned_to := doc.uploaded_by;
    new.assignees := array[doc.uploaded_by];
  elsif found and tg_op = 'UPDATE' and old.private and not doc.private then
    -- The document is shared again: so is its reminder.
    new.private := false;
  end if;
  return new;
end;
$$;

drop trigger if exists household_tasks_document_reminder_just_me on household_tasks;
create trigger household_tasks_document_reminder_just_me
  before insert or update on household_tasks
  for each row execute function public.document_reminder_just_me();
