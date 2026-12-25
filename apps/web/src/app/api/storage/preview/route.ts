import { NextResponse } from "next/server";
import { refuse, sessionRoute } from "@/lib/api-route";
import { fileGate } from "@/lib/files/gate";
import { drawPdfFirstPage } from "@/lib/pdf-picture";

// A link to a picture of a PDF's first page, for an app that can't draw PDFs
// (HOUP-1210). { bucket, path } names the file, as in /api/storage, and the
// gate checks it the same way. Its own route, so the drawing library is not
// loaded for every file request.
export const maxDuration = 60;

export const POST = sessionRoute({}, async ({ userId, admin, json }) => {
  const { bucket, path } = await json<{ bucket?: unknown; path?: unknown }>();
  if (typeof bucket !== "string" || typeof path !== "string" || !bucket || !path) return refuse(400, "bucket and path are required");
  const url = await fileGate(admin, userId).preview(bucket, path, drawPdfFirstPage);
  return url ? NextResponse.json({ url }) : refuse(404, "Not found", { gate: true });
});
