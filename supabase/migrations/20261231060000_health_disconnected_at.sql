-- When a person last disconnected their phone's health store.
--
-- `health_disconnect()` deletes what came from every phone of the person, and
-- now also notes the moment. The person's other phones see it at their next
-- sync and stop, or they would send it all back.
--
-- Additive and safe ahead of code: a new nullable column that nothing reads
-- until the app knows the server has it (`health.phone` in server-features.ts),
-- and the same function with one more write.

alter table user_settings add column if not exists health_disconnected_at timestamptz;

create or replace function public.health_disconnect()
returns void
language sql
security definer
set search_path = public
as $$
  update health_workouts set deleted = true where user_id = auth.uid() and source <> 'hand' and not deleted;
  update health_days set deleted = true where user_id = auth.uid() and not deleted;
  insert into user_settings (user_id, health_disconnected_at) values (auth.uid(), now())
    on conflict (user_id) do update set health_disconnected_at = excluded.health_disconnected_at;
$$;
revoke execute on function public.health_disconnect() from public, anon;
grant execute on function public.health_disconnect() to authenticated;
