import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ASSISTANT_PHOTOS_BUCKET, ASSISTANT_PHOTO_MAX_BYTES, assistantPhotoPath, expiredPhotoDays } from "@homeup/core";
import { serverFiles } from "@/lib/files/server-files";
import { PHOTO_URL_TTL_SECONDS } from "@/lib/files/gate";
import { isHouseholdFile, movedInto } from "@/lib/files/moved";
import type { ChatImage } from "./llm";

// Photos in Assistant chats, on the server (core assistant-photos.ts has the
// shared rules). The apps never reach the store, so all of it goes through
// the server's file store here (lib/files/server-files.ts): upload slots
// under the person's household, shrinking a photo before the model sees it,
// short-lived links for the apps, and deleting photos past the keep time.

/** Longest edge the model gets. Anthropic shrinks anything larger anyway, and it keeps tokens and storage down. */
export const MODEL_PHOTO_EDGE = 1568;

/** A JPEG at most this size, already within the edge, goes to the model as it is. */
const ALREADY_SMALL_BYTES = 1_500_000;

/** How long a link to show a photo lasts. The apps fetch new ones with each load. */
export { PHOTO_URL_TTL_SECONDS };

/** How long an upload slot lasts. */
const SLOT_TTL_SECONDS = 15 * 60;

/**
 * A one-time upload slot for a new photo in this person's household. An app
 * that sends the photo's size gets a plain upload link to the file store;
 * an older app (no size) gets the Supabase Storage token it knows, and the
 * photo lands there, where reads still find it.
 */
export async function createPhotoSlot(
  admin: SupabaseClient,
  groupId: string,
  userId: string,
  mimeType: string,
  now = new Date(),
  sizeBytes?: number
): Promise<{ path: string; token?: string; url?: string; headers?: Record<string, string> }> {
  const path = assistantPhotoPath(groupId, userId, crypto.randomUUID(), mimeType, now);
  if (sizeBytes !== undefined) {
    if (!Number.isInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > ASSISTANT_PHOTO_MAX_BYTES) throw new RangeError("photo size");
    const { url, headers } = await serverFiles(admin).uploadUrl(ASSISTANT_PHOTOS_BUCKET, path, mimeType, sizeBytes, SLOT_TTL_SECONDS);
    return { path, url, headers };
  }
  const { data, error } = await admin.storage.from(ASSISTANT_PHOTOS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Could not make an upload slot");
  return { path, token: data.token };
}

/** Turns a photo the right way up and shrinks it to the model's size, as JPEG. */
export async function shrinkPhoto(bytes: Buffer): Promise<Buffer> {
  return sharp(bytes, { failOn: "none" })
    .rotate()
    .resize({ width: MODEL_PHOTO_EDGE, height: MODEL_PHOTO_EDGE, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 80 })
    .toBuffer();
}

async function download(admin: SupabaseClient, path: string): Promise<Buffer | null> {
  const bytes = await serverFiles(admin).get(ASSISTANT_PHOTOS_BUCKET, path).catch((e) => {
    console.warn("[assistant] could not read a photo", e instanceof Error ? e.message : e);
    return null;
  });
  return bytes ? Buffer.from(bytes) : null;
}

/** JPEG files start with FF D8 FF. */
const isJpeg = (b: Buffer) => b.length > 2 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/**
 * The photos sent with this message, ready for the model. Each is shrunk
 * once and the small copy replaces the upload, so the bucket keeps only
 * what the model saw. Null when one of them isn't there (the upload never
 * finished).
 */
export async function preparePhotos(admin: SupabaseClient, paths: readonly string[]): Promise<ChatImage[] | null> {
  const images = await Promise.all(
    paths.map(async (path) => {
      const bytes = await download(admin, path);
      if (!bytes) return null;
      const small = await shrinkPhoto(bytes);
      await replaceWithSmall(admin, path, small);
      return { mimeType: "image/jpeg", data: small.toString("base64") };
    })
  );
  return images.every((i): i is ChatImage => i !== null) ? images : null;
}

/** Photos sent earlier and still kept, for the model to look at again. A photo no longer kept is left out. */
export async function loadKeptPhotos(admin: SupabaseClient, paths: readonly string[]): Promise<ChatImage[]> {
  const images = await Promise.all(
    paths.map(async (path) => {
      const bytes = await download(admin, path);
      if (!bytes) return null;
      const ready = isJpeg(bytes) && bytes.length <= ALREADY_SMALL_BYTES ? bytes : await shrinkPhoto(bytes);
      return { mimeType: "image/jpeg", data: ready.toString("base64") };
    })
  );
  return images.filter((i): i is ChatImage => i !== null);
}

/** Short-lived links to show photos, by path. A photo no longer kept has none. */
export async function photoUrls(admin: SupabaseClient, paths: readonly string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  return serverFiles(admin)
    .viewUrls(ASSISTANT_PHOTOS_BUCKET, paths, PHOTO_URL_TTL_SECONDS)
    .catch((e) => {
      console.warn("[assistant] photo links failed", e instanceof Error ? e.message : e);
      return new Map<string, string>();
    });
}

/** Copies a chat photo, as stored, for filing elsewhere (Documents). */
export async function photoBytes(admin: SupabaseClient, path: string): Promise<Buffer | null> {
  return download(admin, path);
}

/**
 * Puts the small copy in the primary store. An older app's upload sits in
 * Supabase Storage; that copy stays until the keep-time sweep, which clears
 * every store, and reads find the small copy first.
 */
async function replaceWithSmall(admin: SupabaseClient, path: string, small: Buffer): Promise<void> {
  const files = serverFiles(admin);
  try {
    await files.put(ASSISTANT_PHOTOS_BUCKET, path, small, "image/jpeg");
  } catch (e) {
    console.warn("[assistant] could not replace a photo with its small copy", e instanceof Error ? e.message : e);
  }
}

/** Deletes a household's photos older than its keep time, a whole day folder at a time. */
export async function sweepOldPhotos(admin: SupabaseClient, groupId: string, keepDays: number, now = new Date()): Promise<number> {
  const files = serverFiles(admin);
  // Also what someone brought from a household they left; not what somebody took to another one.
  const moved = await movedInto(admin, [groupId]);
  const listed = (await Promise.all([groupId, ...moved.folders].map((folder) => files.list(ASSISTANT_PHOTOS_BUCKET, folder)))).flat();
  const all: string[] = [];
  for (const p of new Set([...listed, ...moved.files])) if (await isHouseholdFile(admin, p, groupId)) all.push(p);
  // Paths are <group>/<yyyy-mm-dd>/<user>-<id>.<ext>.
  const days = [...new Set(all.map((p) => p.split("/")[1]).filter(Boolean))];
  const expired = new Set(expiredPhotoDays(days, keepDays, now));
  const paths = all.filter((p) => expired.has(p.split("/")[1]));
  if (paths.length === 0) return 0;
  await files.remove(ASSISTANT_PHOTOS_BUCKET, paths);
  return paths.length;
}
