-- HOUP-1127: a folder's picture and colour, whether it shows what expires
-- next (HOUP-1137), and files pinned to the top of Documents (HOUP-1138).
--
-- Additive and safe before the app code ships: icon, color and pinned_at are
-- null on every existing row, which the app reads as "automatic, from the
-- folder's name" and "not pinned". An older app that has loaded a documents
-- row sends pinned_at back with it, unchanged.
-- The app checks icon and colour names itself, so a newer app's name on an
-- older app falls back to automatic: the checks here only bound the length.

alter table document_folders add column if not exists icon text
  constraint document_folders_icon_length check (icon is null or length(icon) between 1 and 40);
alter table document_folders add column if not exists color text
  constraint document_folders_color_length check (color is null or length(color) between 1 and 40);
alter table document_folders add column if not exists shows_expiry boolean not null default true;

alter table documents add column if not exists pinned_at timestamptz;

comment on column document_folders.icon is
  'The picture someone chose for the folder (core FOLDER_ICONS). Null = automatic, from the name.';
comment on column document_folders.color is
  'The colour someone chose for the folder (core FOLDER_COLOURS). Null = automatic, from the name.';
comment on column document_folders.shows_expiry is
  'Whether the folder card shows the next file in it that expires.';
comment on column documents.pinned_at is
  'When the file was pinned to the top of Documents, for the whole household. Null = not pinned.';
