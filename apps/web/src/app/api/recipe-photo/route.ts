import { NextResponse } from "next/server";
import sharp from "sharp";
import { RECIPE_PHOTO_BUCKET, RECIPE_PHOTO_MAX_SIDE, recipePhotoPath } from "@homeup/core";
import { getSessionUser } from "@/lib/supabase/session";
import { requireModules } from "@/lib/server-modules";
import { createAdminClient } from "@/lib/supabase/admin";

// A recipe picture from the phone (core recipes/photos.ts). The phone has no
// way to shrink a photo before it uploads, so it sends the camera or gallery
// file here: the server shrinks it to RECIPE_PHOTO_MAX_SIDE, stores it in the
// household's recipe-photos folder and answers with its path. The phone then
// saves the path on the recipe, as web does after its own upload.

const BODY_MAX = 15_000_000;

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const off = await requireModules(user.id, "recipes");
  if (off) return off;

  const recipeId = new URL(request.url).searchParams.get("recipe") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(recipeId)) return NextResponse.json({ error: "Which recipe?" }, { status: 400 });
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > BODY_MAX) return NextResponse.json({ error: "That picture is too big." }, { status: 413 });

  const admin = createAdminClient();
  const { data: recipe } = await admin.from("recipes").select("group_id").eq("id", recipeId).maybeSingle();
  if (!recipe) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: member } = await admin
    .from("group_members")
    .select("user_id")
    .eq("group_id", recipe.group_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.byteLength || bytes.byteLength > BODY_MAX) return NextResponse.json({ error: "That picture is too big." }, { status: 413 });
  let jpeg: Buffer;
  try {
    jpeg = await sharp(bytes, { failOn: "none" })
      .rotate()
      .resize({ width: RECIPE_PHOTO_MAX_SIDE, height: RECIPE_PHOTO_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch {
    return NextResponse.json({ error: "That file isn't a picture." }, { status: 400 });
  }
  const path = recipePhotoPath(recipe.group_id, recipeId, "image/jpeg");
  const { error } = await admin.storage.from(RECIPE_PHOTO_BUCKET).upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  if (error) return NextResponse.json({ error: "The picture couldn't be stored." }, { status: 500 });
  return NextResponse.json({ path });
}
