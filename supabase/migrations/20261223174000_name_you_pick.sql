-- The name a person gives themselves in Settings stays theirs. Signing in with
-- Google writes the Google profile over an account's details each time, and the
-- name with it. The app keeps the picked name in `chosen_name`, which Google
-- never sends, and this puts it back wherever the account is changed. Every
-- place that shows a name goes on reading `full_name`.
--
-- Additive: an account without `chosen_name` is left alone.

create or replace function public.account_keeps_chosen_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  chosen text := nullif(btrim(new.raw_user_meta_data ->> 'chosen_name'), '');
begin
  if chosen is not null then
    new.raw_user_meta_data := new.raw_user_meta_data || jsonb_build_object('full_name', chosen, 'name', chosen);
  end if;
  return new;
end;
$$;

revoke execute on function public.account_keeps_chosen_name() from public, anon, authenticated;

drop trigger if exists on_auth_user_keeps_chosen_name on auth.users;
create trigger on_auth_user_keeps_chosen_name
  before update of raw_user_meta_data on auth.users
  for each row execute function public.account_keeps_chosen_name();
