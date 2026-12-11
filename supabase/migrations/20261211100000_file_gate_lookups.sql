-- HOUP-849: lookups for the file gate (apps/web/src/lib/files/).
-- Before it opens a file, the gate finds every row that names the file's
-- path, of every kind that shares its bucket. These indexes keep those
-- lookups fast as households add files.
-- Additive: indexes only, safe before or after the code that uses them.

create index if not exists documents_group_storage_path_idx on public.documents (group_id, storage_path);
create index if not exists cost_documents_storage_path_idx on public.cost_documents (storage_path);
create index if not exists grocery_sessions_receipt_path_idx on public.grocery_sessions (receipt_path) where receipt_path is not null;
create index if not exists recipes_photo_path_idx on public.recipes (photo_path) where photo_path is not null;
create index if not exists assistant_messages_group_photos_idx on public.assistant_messages (group_id) where photos is not null;
-- No index on photos.storage_path: rows there can hold long listing-site
-- links, which a btree index would refuse, and the table stays small.
