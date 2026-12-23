-- HOUP-1104: files a connected app is sending by link (start_upload and
-- finish_upload, apps/web/src/lib/uploads/pending-uploads.ts). A row is one
-- upload: who started it, through which connection, where its bytes wait and
-- which document it becomes. The daily cleanup removes only what these rows
-- name, and only once an upload can no longer be finished (24 hours).
--
-- Additive and safe ahead of its code: a new table that nothing else reads.
-- Only the server reaches it: RLS is on with no policies, and the app roles
-- have no grant.

create table if not exists pending_uploads (
  id uuid primary key,
  -- No foreign key: a household that is deleted must leave its rows, so the
  -- cleanup still removes the bytes that waited for it.
  group_id uuid not null,
  -- Set null, so the bytes of someone who left are still cleaned up.
  user_id uuid references auth.users(id) on delete set null,
  -- "oauth:<id>" or "pat:<id>": only the connection that started it may finish it.
  connection text not null,
  document_id uuid not null unique,
  -- Where the link writes.
  pending_path text not null,
  -- Where the checked bytes are filed. No link ever points here.
  filed_path text not null,
  filename text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now(),
  -- One finish_upload call at a time.
  claimed_at timestamptz,
  finished_at timestamptz
);

create index if not exists pending_uploads_created_at_idx on pending_uploads (created_at);
create index if not exists pending_uploads_user_idx on pending_uploads (user_id, created_at);

alter table pending_uploads enable row level security;
revoke all on public.pending_uploads from anon, authenticated;
grant select, insert, update, delete on public.pending_uploads to service_role;

-- Someone who changes household starts such an upload again: the row stays with
-- the old household, and never counts as one of its things. The list is the one
-- from 20261223120000 with this table added.
create or replace function public.household_table_rules()
returns table (tbl text, moves boolean, counts text, owner text)
language sql
immutable
set search_path = public
as $$
  values
    -- Who is in the old household, and its plan and switches: the new one has its own.
    ('group_members', false, null, null),
    ('group_invitations', false, null, null),
    ('household_invite_links', false, null, null),
    ('group_entitlements', false, null, null),
    ('group_modules', false, null, null),
    ('assistant_settings', false, null, null),
    ('assistant_member_limits', false, null, null),
    -- Counters and sent marks. Moved, they would use up the new household's
    -- allowance, or stop a reminder it has yet to send.
    ('ai_usage', false, null, null),
    ('assistant_usage', false, null, null),
    ('assistant_web_lookups', false, null, null),
    ('bin_night_pushes', false, null, null),
    ('assistant_telegram_codes', false, null, null),
    ('document_upload_holds', false, null, null),
    -- A file a connected app is still sending is not in Documents yet.
    ('pending_uploads', false, null, null),
    -- Secrets the person typed in for a home of their own. Moving them would
    -- let the new household spend on that key or switch that home's devices.
    ('household_ai_keys', false, 'true', null),
    ('assistant_home_assistant', false, 'true', null),
    -- Written by the app, or only there because something else is.
    ('household_files_moved', true, null, null),
    ('device_push_tokens', true, null, null),
    ('push_subscriptions', true, null, null),
    ('assistant_telegram_links', true, null, null),
    ('assistant_reads', true, null, null),
    ('app_feedback', true, null, null),
    ('grocery_aisles', true, null, null),
    ('grocery_item_library', true, null, null),
    ('recipe_staples', true, null, null),
    ('ingredient_aliases', true, null, null),
    ('bin_plans', true, null, null),
    ('contact_links', true, null, null),
    ('asset_links', true, null, null),
    ('place_rent_months', true, null, null),
    ('bank_accounts', true, null, null),
    ('bank_feed_settings', true, null, null),
    ('up_bank_connections', true, null, null),
    ('checklist_templates', true, 'x.template_key is null', null),
    -- One person's rows (the same owners as core privacy.ts).
    ('checklists', true, 'true', 'private_to'),
    ('contacts', true, 'true', 'created_by'),
    ('documents', true, 'true', 'uploaded_by'),
    ('events', true, 'true', 'created_by'),
    ('grocery_items', true, 'true', 'assigned_to'),
    ('household_tasks', true, 'true', 'assigned_to'),
    ('insurance_policies', true, 'true', 'created_by'),
    ('loyalty_cards', true, 'true', 'created_by'),
    ('setup_items', true, 'true', 'assigned_to'),
    ('assistant_conversations', true, 'exists (select 1 from public.assistant_messages m where m.conversation_id = x.id)', 'owner_id'),
    ('assistant_memories', true, 'true', 'owner_id');
$$;
