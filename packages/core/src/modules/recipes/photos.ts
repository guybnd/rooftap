// Recipe pictures: one per recipe, in the private `recipe-photos` bucket at
// <group>/<recipe>-<random>.<ext> (recipes.photo_path). Rows and the recipe
// screen show them through signed links, signed in one batch per list and
// kept until shortly before they expire. Picking and shrinking a picture
// stays per platform; callers hand in the upload body. The Assistant copies a
// web page's picture on the server (apps/web/src/lib/recipe-photo-server.ts).

import type { SupabaseClient } from '@supabase/supabase-js';
import { signedOrKept } from '../../data/kept-links';
import { envRandomUUID } from '../../data/store-environment';
import { gateFileUrls, gateRemoveFile, gateUpload } from '../../data/file-gate-client';

export const RECIPE_PHOTO_BUCKET = 'recipe-photos';
/** How long a signed link lasts. */
export const RECIPE_PHOTO_URL_TTL_SECONDS = 60 * 60;
/** The longest side a picture is shrunk to before it uploads. */
export const RECIPE_PHOTO_MAX_SIDE = 1200;
export const RECIPE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

type UploadBody = Parameters<ReturnType<SupabaseClient['storage']['from']>['upload']>[1];

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** A fresh path for a recipe's picture. A new name each time, so an old signed link never shows the new picture's slot. */
export function recipePhotoPath(groupId: string, recipeId: string, mimeType: string): string {
  return `${groupId}/${recipeId}-${envRandomUUID().slice(0, 8)}.${EXT[mimeType] ?? 'jpg'}`;
}

/** Uploads a picture and returns its path, to save on the recipe as photo_path. */
export async function uploadRecipePhoto(
  supabase: SupabaseClient,
  input: { groupId: string; recipeId: string; body: UploadBody; mimeType: string; sizeBytes?: number },
): Promise<string> {
  const mimeType = (RECIPE_PHOTO_TYPES as readonly string[]).includes(input.mimeType) ? input.mimeType : 'image/jpeg';
  // Through the file gate when the server has it (.docs/r2-storage.md).
  const size = input.sizeBytes ?? bodySize(input.body);
  if (size) {
    const gated = await gateUpload('recipe-photo', { groupId: input.groupId, itemId: input.recipeId, filename: `photo.${EXT[mimeType] ?? 'jpg'}`, mimeType, sizeBytes: size, body: input.body });
    if (gated && 'error' in gated) throw new Error(gated.error);
    if (gated) return gated.path;
  }
  const path = recipePhotoPath(input.groupId, input.recipeId, mimeType);
  const { error } = await supabase.storage.from(RECIPE_PHOTO_BUCKET).upload(path, input.body, { contentType: mimeType, upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

/** Removes a picture file; a file that is already gone is fine. */
export async function removeRecipePhoto(supabase: SupabaseClient, path: string | null | undefined): Promise<void> {
  if (!path) return;
  if ((await gateRemoveFile(RECIPE_PHOTO_BUCKET, path)) === undefined) await supabase.storage.from(RECIPE_PHOTO_BUCKET).remove([path]);
  signed.delete(path);
}

const signed = new Map<string, { url: string; until: number }>();
/** A link is reused until a few minutes before it expires. */
const REUSE_MS = (RECIPE_PHOTO_URL_TTL_SECONDS - 5 * 60) * 1000;

/** The byte size of an in-memory upload body, when it has one. */
function bodySize(body: unknown): number | undefined {
  if (body && typeof body === 'object') {
    if ('size' in body && typeof (body as Blob).size === 'number') return (body as Blob).size;
    if ('byteLength' in body && typeof (body as ArrayBuffer).byteLength === 'number') return (body as ArrayBuffer).byteLength;
  }
  return undefined;
}

/** A signed link for each path that has one, from the cache or one batch request. */
export async function recipePhotoUrls(supabase: SupabaseClient, paths: readonly string[], now = Date.now()): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const missing: string[] = [];
  for (const path of new Set(paths)) {
    const hit = signed.get(path);
    if (hit && hit.until > now) out.set(path, hit.url);
    else missing.push(path);
  }
  if (missing.length) {
    for (const [path, url] of await signedOrKept('recipe-photo-links', missing, () => signRecipePhotos(supabase, missing, now))) out.set(path, url);
  }
  return out;
}

async function signRecipePhotos(supabase: SupabaseClient, paths: string[], now: number): Promise<Map<string, string>> {
  let links = await gateFileUrls(RECIPE_PHOTO_BUCKET, paths);
  if (!links) {
    links = new Map();
    const { data } = await supabase.storage.from(RECIPE_PHOTO_BUCKET).createSignedUrls(paths, RECIPE_PHOTO_URL_TTL_SECONDS);
    for (const row of data ?? []) if (row.path && row.signedUrl && !row.error) links.set(row.path, row.signedUrl);
  }
  // The gate's photo links last an hour too.
  for (const [path, url] of links) signed.set(path, { url, until: now + REUSE_MS });
  return links;
}

let pending: { supabase: SupabaseClient; waiters: Map<string, ((url: string | null) => void)[]> } | null = null;

/**
 * One picture's signed link. Rows that mount together each ask for their own
 * picture; the asks of one moment go out as one batch request.
 */
export function requestRecipePhotoUrl(supabase: SupabaseClient, path: string): Promise<string | null> {
  const hit = cachedRecipePhotoUrl(path);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    if (!pending) {
      const batch = { supabase, waiters: new Map<string, ((url: string | null) => void)[]>() };
      pending = batch;
      setTimeout(() => {
        pending = null;
        recipePhotoUrls(batch.supabase, [...batch.waiters.keys()])
          .then((urls) => {
            for (const [p, fns] of batch.waiters) for (const fn of fns) fn(urls.get(p) ?? null);
          })
          .catch(() => {
            for (const fns of batch.waiters.values()) for (const fn of fns) fn(null);
          });
      }, 0);
    }
    const list = pending.waiters.get(path) ?? [];
    list.push(resolve);
    pending.waiters.set(path, list);
  });
}

/** The signed link already in the cache, so a row that remounts shows its picture at once. */
export function cachedRecipePhotoUrl(path: string | null | undefined, now = Date.now()): string | null {
  if (!path) return null;
  const hit = signed.get(path);
  return hit && hit.until > now ? hit.url : null;
}

/** Test helper. */
export function clearRecipePhotoUrls(): void {
  signed.clear();
}
