import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RECIPE_PHOTO_BUCKET, RECIPE_PHOTO_MAX_SIDE, recipePhotoPath } from "@homeup/core";
import { fetchImage } from "@/lib/assistant/web-tools";
import type { Dial } from "@/lib/public-fetch";
import { isHouseholdFile } from "@/lib/files/moved";
import { serverFiles } from "@/lib/files/server-files";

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
  /** For tests: without it the picture is opened by public-fetch. */
  dial?: Dial
): Promise<{ path: string } | { error: string }> {
  const image = await fetchImage(url, dial);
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
  try {
    await serverFiles(admin).put(RECIPE_PHOTO_BUCKET, path, jpeg, "image/jpeg");
  } catch {
    return { error: "The picture couldn't be stored." };
  }
  return { path };
}

/**
 * Deletes a stored recipe picture; a file that is already gone is fine. The
 * path comes from a row a member can edit, so a path outside this
 * household's folder is left alone.
 */
export async function removeStoredRecipePhoto(admin: SupabaseClient, groupId: string, path: string): Promise<void> {
  if (!(await isHouseholdFile(admin, path, groupId))) return;
  await serverFiles(admin).remove(RECIPE_PHOTO_BUCKET, [path]);
}

/** Stores a picture the server already shrank (the phone's upload route). */
export async function storeRecipeJpeg(admin: SupabaseClient, path: string, jpeg: Buffer): Promise<boolean> {
  try {
    await serverFiles(admin).put(RECIPE_PHOTO_BUCKET, path, jpeg, "image/jpeg");
    return true;
  } catch {
    return false;
  }
}
