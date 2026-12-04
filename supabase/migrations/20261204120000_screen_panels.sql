-- Dashboard panels each person chose per screen: their order and the ones
-- turned off (core screen-panels.ts). Null means every panel, in the default
-- order. Additive: older app versions never read it.
alter table public.user_settings add column if not exists screen_panels jsonb;
