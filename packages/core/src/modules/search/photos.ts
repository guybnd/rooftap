// Apartment photo data access, shared by web's components/photo-gallery.tsx
// and mobile's features/homesearch/photo-gallery.tsx. Both used to run these
// same `photos` table / `apartment-photos` bucket queries inline. Picking,
// compressing and reading files stays per platform; callers hand in the
// upload body.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Photo } from '../../types';
import { answered, keptRead } from '../../data/kept-reads';
import { signedOrKept } from '../../data/kept-links';
import { gateAvailable, gateFileUrls, gateUpload, removeStoredFile } from '../../data/file-gate-client';

export const APARTMENT_PHOTO_BUCKET = 'apartment-photos';

export type UploadBody = Parameters<ReturnType<SupabaseClient['storage']['from']>['upload']>[1];

/**
 * How long a photo's signed URL stays valid. Long enough that a gallery left
 * open keeps loading; each list call signs afresh.
 */
export const APARTMENT_PHOTO_URL_TTL_SECONDS = 60 * 60;

// Supabase Storage links, and the file store's links for listing PDF
// pictures (".../apartment-photos/pdf-extracts/...", any S3-style host).
const BUCKET_URL_PATTERN = new RegExp(
  `/storage/v1/object/(?:public|sign)/${APARTMENT_PHOTO_BUCKET}/([^?#]+)|/${APARTMENT_PHOTO_BUCKET}/(pdf-extracts/[^?#]+)`,
);

/**
 * The bucket path behind a photo row, or null when the photo lives elsewhere
 * (a listing site's image URL). Some rows hold one of this bucket's own URLs
 * rather than a path (parse-listing's PDF extracts: public URLs before, signed
 * ones since, from Supabase Storage or the file store); those map back to the
 * path so they get signed afresh.
 */
export function apartmentPhotoPath(storagePath: string): string | null {
  if (!storagePath.startsWith('http')) return storagePath;
  const match = BUCKET_URL_PATTERN.exec(storagePath);
  const path = match ? (match[1] ?? match[2]) : undefined;
  return path ? decodeURIComponent(path) : null;
}

/**
 * Viewable URLs for photos, in the same order. Files in the bucket get signed
 * URLs, so they keep opening once the bucket is private; other URLs pass
 * through. A file that fails to sign falls back to its public URL, which works
 * only while the bucket is still public.
 */
export async function apartmentPhotoUrls(
  supabase: SupabaseClient,
  photos: Pick<Photo, 'storage_path'>[],
): Promise<string[]> {
  const bucket = supabase.storage.from(APARTMENT_PHOTO_BUCKET);
  const paths = photos.map((photo) => apartmentPhotoPath(photo.storage_path));
  const toSign = [...new Set(paths.filter((path): path is string => path !== null))];
  const links = toSign.length > 0 ? await signedOrKept('home-photo-links', toSign, () => signApartmentPhotos(bucket, toSign)) : new Map<string, string>();
  return photos.map((photo, i) => {
    const path = paths[i];
    if (path === null) return photo.storage_path;
    return links.get(path) ?? bucket.getPublicUrl(path).data.publicUrl;
  });
}

type PhotoBucket = ReturnType<SupabaseClient['storage']['from']>;

async function signApartmentPhotos(bucket: PhotoBucket, paths: string[]): Promise<Map<string, string>> {
  // The file gate signs from wherever the file is (.docs/r2-storage.md).
  const gated = await gateFileUrls(APARTMENT_PHOTO_BUCKET, paths);
  if (gated) return gated;
  const links = new Map<string, string>();
  const { data } = await bucket.createSignedUrls(paths, APARTMENT_PHOTO_URL_TTL_SECONDS);
  for (const row of data ?? []) if (row.path && row.signedUrl && !row.error) links.set(row.path, row.signedUrl);
  return links;
}

/** An apartment's photos, main photo first then oldest first, with their URLs keyed by photo id. */
export async function listApartmentPhotos(
  supabase: SupabaseClient,
  apartmentId: string,
): Promise<{ photos: Photo[]; urls: Record<string, string> }> {
  const photos = await keptRead(`home-photos:${apartmentId}`, async () =>
    answered<Photo>(
      await supabase
        .from('photos')
        .select('*')
        .eq('apartment_id', apartmentId)
        .order('is_main', { ascending: false })
        .order('created_at', { ascending: true }),
    ),
  );
  const list = await apartmentPhotoUrls(supabase, photos);
  const urls: Record<string, string> = {};
  photos.forEach((photo, i) => {
    urls[photo.id] = list[i];
  });
  return { photos, urls };
}

/**
 * Upload one file to `<userId>/<apartmentId>/<filename>` and record it.
 * Returns false when the storage upload fails (nothing is recorded then).
 */
export async function uploadApartmentPhoto(
  supabase: SupabaseClient,
  opts: {
    userId: string;
    /** The household, for the file gate. Looked up from the home when left out. */
    groupId?: string;
    apartmentId: string;
    filename: string;
    body: UploadBody;
    contentType: string;
    sizeBytes?: number;
    room: string | null;
    isMain: boolean;
    /** Where the photo came from ("screenshot"), when not taken in the gallery. */
    caption?: string;
  },
): Promise<boolean> {
  let storagePath = `${opts.userId}/${opts.apartmentId}/${opts.filename}`;
  // Through the file gate when the server has it; it names the path.
  const size = opts.sizeBytes ?? (opts.body as Blob | undefined)?.size ?? (opts.body as ArrayBuffer | undefined)?.byteLength;
  const groupId = size && gateAvailable() ? opts.groupId ?? (await homeGroupId(supabase, opts.apartmentId)) : undefined;
  const contentType = photoType(opts.contentType, opts.filename);
  const gated = size && groupId
    ? await gateUpload('home-photo', { groupId, itemId: opts.apartmentId, filename: opts.filename, mimeType: contentType, sizeBytes: size, body: opts.body })
        .catch(() => ({ error: 'upload failed' }))
    : undefined;
  if (gated && 'error' in gated) return false;
  if (gated) storagePath = gated.path;
  else {
    const { error } = await supabase.storage
      .from(APARTMENT_PHOTO_BUCKET)
      .upload(storagePath, opts.body, { contentType });
    if (error) return false;
  }
  await supabase.from('photos').insert({
    apartment_id: opts.apartmentId,
    storage_path: storagePath,
    room: opts.room || null,
    is_main: opts.isMain,
    ...(opts.caption ? { caption: opts.caption } : {}),
  });
  return true;
}

/** The photo's type as stores expect it: some phones say image/jpg, IMAGE/JPEG or nothing at all. */
function photoType(type: string, filename: string): string {
  const t = type.trim().toLowerCase();
  if (t === 'image/jpg') return 'image/jpeg';
  if (t.startsWith('image/')) return t;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' }[ext] ?? 'image/jpeg';
}

async function homeGroupId(supabase: SupabaseClient, apartmentId: string): Promise<string | undefined> {
  const { data } = await supabase.from('apartments').select('group_id').eq('id', apartmentId).maybeSingle();
  return (data as { group_id?: string } | null)?.group_id ?? undefined;
}

/** Remove a photo's row, then its stored file (when it has one). Returns false if the row delete failed. */
export async function deleteApartmentPhoto(supabase: SupabaseClient, photo: Photo): Promise<boolean> {
  const { data, error } = await supabase.from('photos').delete().eq('id', photo.id).select('id');
  if (error || !data?.length) return false;
  if (!photo.storage_path.startsWith('http')) await removeStoredFile(supabase, APARTMENT_PHOTO_BUCKET, photo.storage_path);
  return true;
}

/**
 * Make `photo` the apartment's main photo. Clears the current main first; if
 * setting the new one fails, the previous main is restored. Returns whether
 * the new main was set.
 */
export async function setMainApartmentPhoto(
  supabase: SupabaseClient,
  apartmentId: string,
  photo: Photo,
  previousMain: Photo | undefined,
): Promise<boolean> {
  const { error: clearErr } = await supabase
    .from('photos')
    .update({ is_main: false })
    .eq('apartment_id', apartmentId)
    .eq('is_main', true);
  if (clearErr) return false;
  const { error: setErr } = await supabase.from('photos').update({ is_main: true }).eq('id', photo.id);
  if (setErr && previousMain) {
    await supabase.from('photos').update({ is_main: true }).eq('id', previousMain.id);
  }
  return !setErr;
}

/** Tag a photo with a room; an empty room clears the tag. */
export async function updateApartmentPhotoRoom(supabase: SupabaseClient, photoId: string, room: string): Promise<void> {
  await supabase.from('photos').update({ room: room || null }).eq('id', photoId);
}

/**
 * Viewable URLs for an apartment's photos, main photo first then oldest first
 * (the card's slideshow). Empty when it has none. HOUP-908.
 */
export async function apartmentPhotoUrlsFor(supabase: SupabaseClient, apartmentId: string): Promise<string[]> {
  const { data } = await supabase
    .from('photos')
    .select('storage_path, is_main')
    .eq('apartment_id', apartmentId)
    .order('is_main', { ascending: false })
    .order('created_at', { ascending: true });
  if (!data || data.length === 0) return [];
  return apartmentPhotoUrls(supabase, data);
}

/**
 * Saves a listing's own picture URLs as the apartment's photos, the first one
 * as the main photo. Does nothing for an empty list. HOUP-908.
 */
export async function addListingPhotos(supabase: SupabaseClient, apartmentId: string, imageUrls: readonly string[]): Promise<void> {
  if (imageUrls.length === 0) return;
  const rows = imageUrls.map((imageUrl, i) => ({
    apartment_id: apartmentId,
    storage_path: imageUrl,
    caption: 'listing',
    is_main: i === 0,
  }));
  await supabase.from('photos').insert(rows);
}
