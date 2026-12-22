import { NextResponse } from "next/server";
import type { Document } from "@homeup/core";
import { AiBlockedError, aiBlockedResponse, memberGroupId, recordAiRead, resolveAiKey, type ResolvedAiKey } from "@/lib/ai/access";
import { parseReceiptFromImages } from "@/lib/ai/parser";
import { extractImagesFromPdf } from "@/lib/pdf-server";
import { getSessionUser } from "@/lib/supabase/session";
import { requireModules } from "@/lib/server-modules";
import { documentContents } from "@/lib/document-contents";
import { toolData } from "@/lib/mcp/tool-data";
import { createAdminClient } from "@/lib/supabase/admin";

// FLUX-82: parse a purchase receipt/invoice photo into structured fields to
// prefill the Warranties form. Accepts image data URLs directly, or a base64 PDF
// which is rendered to images server-side (reusing the listing-parser pipeline),
// or the id of a saved document (HOUP-1063: the Filed card's Cost and Grocery
// bill), which the server reads itself.
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A saved document's text or pictures, or null when this person may not see it (tool-data's privacy rule). */
async function savedDocument(userId: string, id: unknown) {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const admin = createAdminClient();
  const groupId = await memberGroupId(admin, userId);
  if (!groupId) return null;
  const doc = await toolData(admin, { userId, groupId, shared: false }).row<Document>("documents", id);
  return doc ? documentContents(admin, groupId, doc) : null;
}

export async function POST(request: Request) {
  // Gate this AI-cost endpoint behind a valid session (cookie web, or Bearer
  // native — HOUP-216, same getSessionUser() pattern as /api/calendar/*).
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { images, pdf, documentId } = (await request.json().catch(() => ({}))) as { images?: unknown; pdf?: unknown; documentId?: unknown };
  // A receipt from the camera belongs to Groceries; a saved file (HOUP-1063)
  // is read for a cost or a shop, whichever is on, and belongs to Documents.
  const fromDocument = documentId !== undefined;
  const off = await requireModules(user.id, fromDocument ? "documents" : "groceries");
  if (off) return off;
  let aiKey: ResolvedAiKey;
  try {
    aiKey = await resolveAiKey(user.id, "receipt");
  } catch (e) {
    if (e instanceof AiBlockedError) return aiBlockedResponse(e);
    throw e;
  }

  if (!fromDocument && !(Array.isArray(images) && images.length) && !pdf) {
    return NextResponse.json({ error: "An image or PDF is required" }, { status: 400 });
  }

  try {
    let dataUrls: string[] = Array.isArray(images) ? images : [];

    let text: string | null = null;
    if (fromDocument) {
      const file = await savedDocument(user.id, documentId);
      if (!file) return NextResponse.json({ error: "No such document" }, { status: 404 });
      if (!file.text && !file.images.length) return NextResponse.json({ error: "Could not read the file." }, { status: 422 });
      text = file.text;
      dataUrls = file.images;
    } else if (!dataUrls.length && pdf) {
      // `pdf` is a base64 string (optionally a data URL); strip any prefix.
      const base64 = String(pdf).replace(/^data:[^;]+;base64,/, "");
      const buf = Buffer.from(base64, "base64");
      const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      dataUrls = await extractImagesFromPdf(arrayBuffer);
      if (!dataUrls.length) {
        return NextResponse.json({ error: "Could not read the PDF." }, { status: 422 });
      }
    }

    const parsed = await parseReceiptFromImages(dataUrls, aiKey, text);
    await recordAiRead(aiKey);
    return NextResponse.json(parsed);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Parse failed";
    const status = message.includes("is not configured") ? 500 : 502;
    return NextResponse.json({ error: `Parse failed: ${message}` }, { status });
  }
}
