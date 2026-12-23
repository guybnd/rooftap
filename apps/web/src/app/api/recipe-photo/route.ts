import sharp from "sharp";
import { RECIPE_PHOTO_MAX_SIDE, recipePhotoPath } from "@homeup/core";
import { storeRecipeJpeg } from "@/lib/recipe-photo-server";
import { refuse, sessionRoute } from "@/lib/api-route";

// A recipe picture from the phone (core recipes/photos.ts). The phone has no
// way to shrink a photo before it uploads, so it sends the camera or gallery
// file here: the server shrinks it to RECIPE_PHOTO_MAX_SIDE, stores it in the
// household's recipe-photos folder (through the server's file store) and answers with its path. The phone then
// saves the path on the recipe, as web does after its own upload.

const BODY_MAX = 15_000_000;

export const POST = sessionRoute({ modules: ["recipes"] }, async ({ userId, admin, request, query }) => {
  const recipeId = query.get("recipe") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(recipeId)) return refuse(400, "Which recipe?");
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > BODY_MAX) return refuse(413, "That picture is too big.");
  const { data: recipe } = await admin.from("recipes").select("group_id").eq("id", recipeId).maybeSingle();
  if (!recipe) return refuse(404, "Not found");
  const { data: member } = await admin
    .from("group_members")
    .select("user_id")
    .eq("group_id", recipe.group_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!member) return refuse(404, "Not found");

  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.byteLength || bytes.byteLength > BODY_MAX) return refuse(413, "That picture is too big.");
  let jpeg: Buffer;
  try {
    jpeg = await sharp(bytes, { failOn: "none" })
      .rotate()
      .resize({ width: RECIPE_PHOTO_MAX_SIDE, height: RECIPE_PHOTO_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch {
    return refuse(400, "That file isn't a picture.");
  }
  const path = recipePhotoPath(recipe.group_id, recipeId, "image/jpeg");
  if (!(await storeRecipeJpeg(admin, path, jpeg))) return refuse(500, "The picture couldn't be stored.");
  return { path };
});
