-- A browser push address is a public https site with a real name (HOUP-1075).
-- The server posts to it, and a person can write this table past the
-- subscribe route, so an address inside the server's own network is refused
-- here. A name that leads inside still passes: the web server checks the
-- address again when it connects (public-fetch.ts), the Edge Functions don't.
--
-- Additive: existing rows stay (not valid), and every real push service has
-- such an address.
alter table public.push_subscriptions drop constraint if exists push_subscriptions_public_address;
alter table public.push_subscriptions add constraint push_subscriptions_public_address
  check (
    endpoint ~* '^https://([a-z0-9_-]+\.)+[a-z][a-z0-9-]*[a-z0-9](:443)?(/|$)'
    and endpoint !~* '^https://[^/:]*\.(local|localhost|internal|lan|home|arpa)(:443)?(/|$)'
  ) not valid;
