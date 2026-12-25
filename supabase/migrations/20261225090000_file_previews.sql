-- Pictures of a file's first page (HOUP-1210), so a phone can show a PDF the
-- way it shows a photo. The server draws one the first time someone opens
-- the file, and keeps it here as documents/<path>.webp or
-- cost-documents/<path>.webp.
--
-- Additive and safe ahead of code: a new private bucket that older code never
-- names. It has no storage policies on purpose: apps can't list, read or
-- write it directly. A picture opens only through the server's file gate,
-- which checks every row that names the file itself, so the picture of a
-- "Just me" file is only for its owner.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('file-previews', 'file-previews', false, 5242880, array['image/webp'])
on conflict (id) do nothing;
