import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RECIPE_PHOTO_BUCKET, RECIPE_PHOTO_MAX_SIDE, recipePhotoPath } from "@homeup/core";
import { fetchImage } from "@/lib/assistant/web-tools";
import { isPathInGroup } from "@/lib/files/paths";

// Copies a web page's recipe picture into the household's recipe-photos
// folder (core recipes/photos.ts), so the recipe never depends on the other
// site keeping the file, and the apps load it like any other picture. The
// picture is shrunk and re-encoded, which also drops whatever else the file
// carried.

/** The stored picture's path, or an error to report beside the saved recipe. */
export async function copyRecipePhoto(
  admin: SupabaseClient,
  groupId: string,
  recipeId: string,
  url: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ path: string } | { error: string }> {
  const image = await fetchImage(url, fetchImpl);
  if ("error" in image) return image;
  let jpeg: Buffer;
  try {
    jpeg = await sharp(image.bytes, { failOn: "none" })
      .rotate()
      .resize({ width: RECIPE_PHOTO_MAX_SIDE, height: RECIPE_PHOTO_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch {
    return { error: "That link isn't a picture." };
  }
  const path = recipePhotoPath(groupId, recipeId, "image/jpeg");
  const { error } = await admin.storage.from(RECIPE_PHOTO_BUCKET).upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  if (error) return { error: "The picture couldn't be stored." };
  return { path };
}

/**
 * Deletes a stored recipe picture; a file that is already gone is fine. The
 * path comes from a row a member can edit, so a path outside this
 * household's folder is left alone.
 */
export async function removeStoredRecipePhoto(admin: SupabaseClient, groupId: string, path: string): Promise<void> {
  if (!isPathInGroup(path, groupId)) return;
  await admin.storage.from(RECIPE_PHOTO_BUCKET).remove([path]);
}
