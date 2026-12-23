-- What a visitor of the public demo can't do (HOUP-855).
--
-- Anyone can sign in as the demo person, so nothing they do may reach past
-- the demo household or outlive the nightly reset: no keys, no connected
-- apps or accounts, no invites, and no joining another household. The rule
-- sits in the database, so it holds for the app, the API and direct calls.
-- The server puts `demo_password` in the demo person's app_metadata, which
-- only the server can write; a server without a demo has nobody marked.
--
-- Safe before the matching app code: only the demo person is refused.

create or replace function public.is_demo_person(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from auth.users u where u.id = p_user and u.raw_app_meta_data ? 'demo_password');
$$;
revoke execute on function public.is_demo_person(uuid) from public, anon, authenticated;
grant execute on function public.is_demo_person(uuid) to service_role;

-- The argument names the column with the person who is making the row. A
-- signed-in demo person is refused whatever the row says.
create or replace function public.refuse_demo_person()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if is_demo_person(auth.uid()) or (tg_nargs > 0 and is_demo_person((to_jsonb(new) ->> tg_argv[0])::uuid)) then
    raise exception 'The demo account can''t do this.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.refuse_demo_person() from public, anon, authenticated;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('personal_access_tokens', 'user_id'),
      ('oauth_authorization_codes', 'user_id'),
      ('oauth_tokens', 'user_id'),
      ('google_calendar_connections', 'user_id'),
      ('assistant_telegram_codes', 'user_id'),
      ('assistant_telegram_links', 'user_id'),
      ('assistant_home_assistant', 'created_by'),
      ('up_bank_connections', 'user_id'),
      ('household_ai_keys', 'created_by'),
      ('household_invite_links', 'created_by'),
      ('group_invitations', 'invited_by')
    ) as v(tbl, who)
  loop
    execute format(
      'create or replace trigger refuse_demo_person before insert on public.%I for each row execute function public.refuse_demo_person(%L)',
      t.tbl, t.who);
  end loop;
end;
$$;

-- Joining: the nightly reset puts the demo household's own people in as the
-- server, so only a visitor's own joining is refused.
create or replace trigger refuse_demo_person before insert on public.group_members
  for each row execute function public.refuse_demo_person();
create or replace trigger refuse_demo_person before insert on public.groups
  for each row execute function public.refuse_demo_person();
