# Document storage on Cloudflare R2

> **TL;DR** Hosted Rooftap keeps documents-store files in Cloudflare R2 (free up to 10 GB, no download fees, per-file cap by household plan). Supabase Storage stays the fallback: for self-hosted servers, for files not copied yet, and whenever R2 or the API can't be reached. Existing files are copied by a script that never deletes anything.

## The file gate

Every hosted file is reached through one server component, the file gate (`apps/web/src/lib/files/`). In R2 our server is the only lock on a file, so nothing else may sign a link, upload, read or delete.

- `gate.ts` finds the row that owns the file first. `kinds.ts` lists each kind: a document, a cost line's receipt, a grocery receipt, a recipe photo, a home search photo and an Assistant message's photo.
- Then it runs three checks. The person is a member of the row's household. The row's privacy rule lets them see it (the same `canSee` rule as the Assistant's tools). The row's path is in that household's folder (`paths.ts`). Only then does it build the key and ask the store. A failed check answers "not found".
- An upload names its item (`groupId`, `itemId`); the gate chooses the path, `<household>/<item>/<random id>-<file name>`, and the app saves that path on its row.
- `store.ts`: one `FileStore` interface with two adapters. `s3Store` works with any S3-compatible store: Cloudflare R2 today, and AWS S3, Backblaze B2 or MinIO by setting `FILE_STORE_ENDPOINT`, `FILE_STORE_REGION`, `FILE_STORE_BUCKET`, `FILE_STORE_ACCESS_KEY_ID` and `FILE_STORE_SECRET_ACCESS_KEY` (without them, the `R2_*` settings below still work). `supabaseStore` is Supabase Storage. Keys are `<bucket>/<path>` in both, so a copy between stores is one to one.
- The store's keys need read, write, delete and list rights on the bucket. Without list rights, AWS S3 answers 403 for a missing file, and the gate reports an outage instead of falling back to Supabase.
- Self-hosted servers have no S3 store: the gate uses Supabase alone, and the Supabase bucket rules stay on as a second lock.
- `files-gate-only.test.ts` fails any file outside the gate that calls Supabase Storage, signs a URL or imports the R2 helpers. Files that still do are listed in `files-gate-baseline.ts`, which only shrinks (epic HOUP-847 moves them).
- A member could point a row of their own at someone's private file. So the gate opens a file only for a person who may see every row, of every kind, that names it. The cost: a member can lock a shared file away from the rest of the household with a private row of their own. Nothing leaks, and the row's owner can undo it.
- `gate.test.ts` runs the household, privacy, path and upload checks on every kind of file. A new kind fails it until it has a case.
- `previews.ts` and the gate's `preview` keep a picture of a PDF's first page, because the phone app cannot draw a PDF. `POST /api/storage/preview` checks the person against the PDF itself, draws the picture on the first request (`apps/web/src/lib/pdf-picture.ts`) and keeps it at `file-previews/<bucket>/<path>.webp`. Files over 30 MB, and files that are locked or broken, get no picture. The `file-previews` bucket has no storage policies, so no app can read it directly. The drawing runs in its own process, one file at a time, and stops after 15 seconds or 800 MB of memory. `removeFiles` deletes a picture with its file, and the daily `/api/uploads/cleanup` deletes pictures whose file went another way. The copy script leaves pictures out, because the server draws them again.

A file stays at the path it was uploaded to. When its owner joins another household, `household_files_moved` notes the new household for the old folder or for one file. If that household is deleted, the row stays with no household, and nobody can open the file. The gate reads it through `householdOfPath` (`apps/web/src/lib/files/moved.ts`) and the storage policies read it through `storage_file_household`. Never compare a path with a household id yourself.

## How it works

- Scope: the `documents` bucket only (the documents store). Legacy buckets (`cost-documents`, `apartment-photos`, `photos`) stay in Supabase.
- R2 keys mirror Supabase paths: the object `documents/<group>/<doc>/<file>` in R2 is the copy of `<group>/<doc>/<file>` in the Supabase `documents` bucket. No database column records where a file lives.
- Both apps call `POST /api/storage`. New requests name an item and go through the gate. Older apps send a path, and the route uses it only to find the document row (`apps/web/src/app/api/storage/route.ts`) through packages/core's seam (`packages/core/src/modules/documents/document-storage.ts`, registered by each app's `lib/document-storage-env.ts`):
  - `upload`: returns a presigned PUT pinned to the file's type and size, or `supabase`.
  - `view`: returns a presigned GET when the R2 copy exists, otherwise `supabase` (the client signs a Supabase URL as before).
  - `delete`: removes the R2 copy. The Supabase original is removed by the client as before.
- Access goes through the file gate (above): the row's household, its privacy rule and its path are checked.
- When the four `R2_*` env vars are unset the route answers `{ provider: "supabase", r2: false }`, and clients stop asking for five minutes. Self-hosted servers need nothing.
- Caps: per household, from its plan in `group_entitlements` (`packages/core/src/entitlements.ts`): Free 20 MB per file and 2 GB in total, Plus 1 GB per file and 25 GB in total, comped (`billing_exempt`) 5 GB per file (R2's single-upload ceiling) with no total. The total counts live `documents` rows (`group_document_bytes`). The route enforces them; clients only pre-check against the largest. Supabase fallback stays 50 MB (`SUPABASE_DOCUMENT_MAX_BYTES`, the bucket limit and the Supabase Free maximum).
- Comping a household (service role only; members can read their row, nobody can write it from the app):
  ```sql
  insert into group_entitlements (group_id, billing_exempt) values ('<group id>', true)
  on conflict (group_id) do update set billing_exempt = true, updated_at = now();
  ```
- Native uploads from the pickers stream from disk (`FileSystem.uploadAsync`), so big files aren't held in JS memory.
- Signing is plain SigV4 in `apps/web/src/lib/r2-sign.mjs` (no S3 SDK), shared with the copy script and tested against AWS's published example.

## One-time setup (hosted)

1. Cloudflare dashboard → R2 → create a bucket (for example `homeup-files`), location Automatic, Standard storage class. Avoid Infrequent Access, which has retrieval fees and a 30-day minimum.
2. Bucket → Settings → CORS policy. The web app PUTs and GETs from the browser:
   ```json
   [
     {
       "AllowedOrigins": ["https://<your web domain>", "http://localhost:3000"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   Write each origin as the browser sends it: scheme and host only, with no trailing slash. `https://homeup.vercel.app/` never matches, so the browser blocks every upload and the page shows "Failed to fetch". The file gate checks this rule once for each web address. A missing origin makes the gate refuse the upload with a clear message and report the origin to add.
3. R2 → Manage API tokens → Create token: Object Read & Write, scoped to that bucket. Note the Access Key ID, the Secret Access Key, and your account id.
4. Vercel → Project → Settings → Environment Variables (Production): `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. Redeploy.
5. Check: upload a document on web and on the phone, open it, and confirm it appears in the R2 bucket under `documents/`.

## Copying existing files

`scripts/storage/copy-files.mjs` copies every hosted file between Supabase Storage and the S3 store, in either direction. It covers all five buckets. Put `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and the store settings (`FILE_STORE_*`, or the four `R2_*` values) in `apps/web/.env.local`, then:

```bash
node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs                       # dry run: Supabase to the S3 store
node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs --apply               # copy
node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs --move-listing-pdfs --apply
node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs --from s3 --to supabase --apply
node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs --from s3 --to s3-target --apply
```

To move to another S3 provider, such as from R2 to AWS S3, set the new store in `TARGET_FILE_STORE_ENDPOINT`, `TARGET_FILE_STORE_BUCKET`, `TARGET_FILE_STORE_ACCESS_KEY_ID`, `TARGET_FILE_STORE_SECRET_ACCESS_KEY` and `TARGET_FILE_STORE_REGION`. Copy with `--to s3-target`. Then point the `FILE_STORE_*` values at the new store.

- It never deletes anything, in either store. The originals stay as the backup.
- A copy counts only when the destination has the same MD5 as the source bytes. Uploads to the S3 store also carry Content-MD5, so the store rejects changed bytes.
- The file gate reads the S3 store first and Supabase second. A partial or failed run is harmless. A second run skips a file that is already there with the same MD5. It reports a different file at the same path and does not overwrite it.
- `--move-listing-pdfs` handles older listing PDF pictures, which sit in `pdf-extracts/<file>` with no household in the path. It copies each one to `pdf-extracts/<household>/<file>` in both stores. Then it points the picture's photo rows at the new path. It skips a picture that rows of two households name.
- It writes `storage-copy-report-<time>.json` (gitignored). The report lists the outcome for each file and the old value of every changed row. A failed run exits with a non-zero code.

To free Supabase space, delete the originals as a separate step. No script does it.

## Turning R2 off

Removing the env vars sends everything back to Supabase, but files uploaded while R2 was on exist only in R2 and would stop opening. Copy those back to Supabase first.
