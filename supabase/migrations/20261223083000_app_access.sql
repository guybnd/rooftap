-- HOUP-1102: what each connected app may do: read only, read and add files, or
-- full access. See packages/core/src/app-access.ts and
-- apps/web/src/lib/mcp-settings.ts.
--
-- Additive and safe ahead of its code: one new column per table, and every
-- connection, sign-in code and bot API key that exists keeps the full access
-- it has today. Older code never reads the column. The tables already have RLS
-- on with no policies (only the server reaches them), and their grants.

alter table oauth_authorization_codes add column if not exists access text not null default 'full'
  check (access in ('read', 'files', 'full'));
alter table oauth_tokens add column if not exists access text not null default 'full'
  check (access in ('read', 'files', 'full'));
alter table personal_access_tokens add column if not exists access text not null default 'full'
  check (access in ('read', 'files', 'full'));
