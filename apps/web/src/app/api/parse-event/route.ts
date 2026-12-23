import { aiReadRoute } from "@/lib/ai/read-route";
import { normalizeParsedEvent, type Document } from "@homeup/core";
import { parseEventDetails } from "@/lib/ai/parser";
import { extractImagesFromPdf, extractPdfText, pdfBytes } from "@/lib/pdf-server";
import { eventPageText, fetchEventPage } from "@/lib/event-page";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fileGate } from "@/lib/files/gate";
import { canSee } from "@homeup/core";
import { errorText, refuse } from "@/lib/api-route";
import { personTimeZone, todayIn } from "@/lib/person-time-zone";

// Calendar: fill an event from a link or a ticket. Takes one of `url` (an
// event or ticketing page), `images` (ticket photos or screenshots as data
// URLs), `pdf` (a ticket PDF, base64) or `documentId` (a photo or PDF already
// in the household's Documents, for "Add to calendar" there). Answers with core's
// ParsedEventDetails; the event form applies it. .ics files never come here,
// the device reads them with core's parseIcs.
export const maxDuration = 60;

export const POST = aiReadRoute("event", { modules: ["calendar"] }, async ({ userId, admin, read, json }) => {
  const body = await json<{ url?: unknown; documentId?: unknown; images?: string[]; pdf?: unknown }>();
  const { url, documentId } = body;
  let { images, pdf } = body;
  if (!url && !images?.length && !pdf && !documentId) {
    return refuse(400, "A link, image or PDF is required");
  }

  if (typeof documentId === "string" && documentId) {
    const file = await readGroupDocument(admin, userId, documentId);
    if ("error" in file) return refuse(file.status, file.error);
    if (file.mimeType === "application/pdf") pdf = file.base64;
    else images = [`data:${file.mimeType};base64,${file.base64}`];
  }

  // A date with no year, or "this Friday", is read from the person's own day.
  const today = todayIn(await personTimeZone(admin, userId));
  let raw: Record<string, unknown>;
  let sourceUrl: string | undefined;

  if (typeof url === "string" && url.trim()) {
    let page: { url: string; html: string };
    try {
      page = await fetchEventPage(url);
    } catch (error) {
      return refuse(422, errorText(error, "The page couldn't be read."));
    }
    sourceUrl = page.url;
    raw = await read((key) => parseEventDetails({ text: eventPageText(page.html), url: page.url }, today, key));
  } else if (Array.isArray(images) && images.length) {
    raw = await read((key) => parseEventDetails({ images: images.slice(0, 4) }, today, key));
  } else {
    const arrayBuffer = pdfBytes(pdf);
    // E-tickets are usually text PDFs; read the text, and fall back to
    // rendering the pages when there's too little of it (a scanned ticket).
    const text = await extractPdfText(arrayBuffer.slice(0)).catch(() => "");
    if (text.trim().length >= 80) {
      raw = await read((key) => parseEventDetails({ text: text.slice(0, 30_000) }, today, key));
    } else {
      const pages = await extractImagesFromPdf(arrayBuffer);
      if (!pages.length) {
        return refuse(422, "Could not read the PDF.");
      }
      raw = await read((key) => parseEventDetails({ images: pages.slice(0, 4) }, today, key));
    }
  }

  const details = normalizeParsedEvent({ ...raw, source_url: sourceUrl });
  if (!details.title && !details.start_date) {
    return refuse(422, "No event details found there.");
  }
  return details;
});

/** A document from one of the user's households, as base64, read with the service role after a membership check. */
async function readGroupDocument(
  admin: SupabaseClient,
  userId: string,
  documentId: string
): Promise<{ base64: string; mimeType: string } | { error: string; status: number }> {
  const { data: doc } = await admin.from("documents").select("*").eq("id", documentId).eq("deleted", false).maybeSingle();
  const document = doc as Document | null;
  // Someone else's Just me file reads as missing, before anything about it is said (HOUP-851).
  if (!document || !canSee("documents", document, { userId })) return { error: "That document wasn't found.", status: 404 };
  const mimeType = document.mime_type ?? "";
  if (mimeType !== "application/pdf" && !mimeType.startsWith("image/")) {
    return { error: "Only a photo or PDF can fill an event.", status: 422 };
  }
  // The file gate checks the household, the document's privacy and its path.
  const bytes = await fileGate(admin, userId).read("document", { id: document.id });
  if (!bytes) return { error: "That document couldn't be read.", status: 404 };
  return { base64: Buffer.from(bytes).toString("base64"), mimeType };
}
