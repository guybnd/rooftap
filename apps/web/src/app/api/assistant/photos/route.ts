import { reportError } from "@homeup/core";
import { NextResponse } from "next/server";
import { ASSISTANT_PHOTO_MAX_BYTES, ASSISTANT_PHOTO_MAX_LABEL, ASSISTANT_PHOTO_TYPES, assistantPhotoType } from "@homeup/core";
import { assistantErrorResponse, assistantRequest } from "@/lib/assistant/service";
import { createPhotoSlot } from "@/lib/assistant/photos";

// A one-time upload slot for a photo to send in an Assistant chat. The
// apps can't reach the store, so this slot (under the person's household
// and their own name) is the only way in. Apps that send the photo's size
// get a plain upload link (lib/assistant/photos.ts).
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { mimeType?: unknown; sizeBytes?: unknown };
  const mimeType = assistantPhotoType(typeof body.mimeType === "string" ? body.mimeType : null);
  if (!mimeType || !ASSISTANT_PHOTO_TYPES.includes(mimeType)) return assistantErrorResponse(400, "Attach a photo (JPEG, PNG, WebP or GIF).");
  const sizeBytes = body.sizeBytes === undefined ? undefined : Number(body.sizeBytes);
  if (sizeBytes !== undefined && !(Number.isInteger(sizeBytes) && sizeBytes > 0 && sizeBytes <= ASSISTANT_PHOTO_MAX_BYTES)) {
    return assistantErrorResponse(400, `That photo is too large (max ${ASSISTANT_PHOTO_MAX_LABEL}).`);
  }
  const ctx = await assistantRequest();
  if ("error" in ctx) return ctx.error;
  try {
    return NextResponse.json(await createPhotoSlot(ctx.admin, ctx.groupId, ctx.userId, mimeType, new Date(), sizeBytes));
  } catch (e) {
    reportError("[assistant] photo slot failed", e);
    return assistantErrorResponse(500, "Could not get the photo ready to upload. Try again.");
  }
}
