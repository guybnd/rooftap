import type { Document, ModuleId } from "@homeup/core";
import { memberGroupId } from "@/lib/ai/access";
import { aiReadRoute } from "@/lib/ai/read-route";
import { parseReceiptFromImages } from "@/lib/ai/parser";
import { extractImagesFromPdf, pdfBytes } from "@/lib/pdf-server";
import { documentContents } from "@/lib/document-contents";
import { toolData } from "@/lib/mcp/tool-data";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refuse, type RouteRequest } from "@/lib/api-route";

// FLUX-82: parse a purchase receipt/invoice photo into structured fields to
// prefill the Warranties form. Accepts image data URLs directly, or a base64 PDF
// which is rendered to images server-side (reusing the listing-parser pipeline),
// or the id of a saved document (HOUP-1063: the Filed card's Cost and Grocery
// bill), which the server reads itself.
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A saved document's text or pictures, or null when this person may not see it (tool-data's privacy rule). */
async function savedDocument(admin: SupabaseClient, userId: string, id: unknown) {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const groupId = await memberGroupId(admin, userId);
  if (!groupId) return null;
  const doc = await toolData(admin, { userId, groupId, shared: false }).row<Document>("documents", id);
  return doc ? documentContents(admin, groupId, doc) : null;
}

interface SentReceipt {
  images?: unknown;
  pdf?: unknown;
  documentId?: unknown;
}

/**
 * A receipt from the camera belongs to Groceries; a saved file (HOUP-1063)
 * is read for a cost or a shop, whichever is on, and belongs to Documents.
 */
async function receiptModule({ json }: RouteRequest): Promise<ModuleId[]> {
  return [(await json<SentReceipt>()).documentId !== undefined ? "documents" : "groceries"];
}

export const POST = aiReadRoute("receipt", { modules: receiptModule }, async ({ userId, admin, read, json }) => {
  const { images, pdf, documentId } = await json<SentReceipt>();
  const fromDocument = documentId !== undefined;
  if (!fromDocument && !(Array.isArray(images) && images.length) && !pdf) {
    return refuse(400, "An image or PDF is required");
  }

  let dataUrls: string[] = Array.isArray(images) ? images : [];

  let text: string | null = null;
  if (fromDocument) {
    const file = await savedDocument(admin, userId, documentId);
    if (!file) return refuse(404, "No such document");
    if (!file.text && !file.images.length) return refuse(422, "Could not read the file.");
    text = file.text;
    dataUrls = file.images;
  } else if (!dataUrls.length && pdf) {
    dataUrls = await extractImagesFromPdf(pdfBytes(pdf));
    if (!dataUrls.length) {
      return refuse(422, "Could not read the PDF.");
    }
  }

  return read((key) => parseReceiptFromImages(dataUrls, key, text));
});
