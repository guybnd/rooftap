-- A new person's settings row said Home Search was the last section they used,
-- so their first start opened it once that tile was on. Unset now means
-- "none yet", which opens Home. Rows already there keep their value.
alter table public.user_settings alter column last_used_section drop default;
