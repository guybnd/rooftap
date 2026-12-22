import { documentMimeFromBytes, reportError, tidyExtractedText, type Document } from "@homeup/core";
import { readDocumentFile } from "@/lib/document-files";
import type { createAdminClient } from "@/lib/supabase/admin";

// What a model can read of a saved document: a PDF's text, a scan's pages or
// the picture itself. For the routes that read a file the person just added
// (/api/documents/read and /api/parse-receipt). The caller checks that the
// person may see the row.

/** A bigger file is not read on the request (memory and time). */
const READ_MAX_BYTES = 15 * 1024 * 1024;
/** A picture sent to the model as is; a bigger one is filed by the rules alone. */
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Pages of a PDF read: a policy's schedule is on its first pages. */
const READ_PAGES = 6;
/** Pictures of a scanned PDF sent to the model. */
const SCAN_IMAGES = 3;
const PDF_TIMEOUT_MS = 20_000;
/** Pictures every model provider takes; another kind (HEIC, SVG) is filed by the rules alone. */
const MODEL_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

/** The work, or null once it runs past the time it may take. */
async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const failed = (e: unknown) => {
    reportError(
      "[documents] could not read a new file's contents",
      e instanceof Error ? e.message : String(e),
    );
    return null;
  };
  return Promise.race([
    work.catch(failed),
    new Promise<null>(
      (resolve) => (timer = setTimeout(() => resolve(null), ms)),
    ),
  ]).finally(() => clearTimeout(timer));
}

/** The file's text and pictures to read, empty when it is missing, too big or neither a PDF nor a picture. */
export async function documentContents(
  admin: ReturnType<typeof createAdminClient>,
  groupId: string,
  doc: Document,
): Promise<{ text: string | null; images: string[]; mimeType: string | null }> {
  const none = { text: null, images: [], mimeType: doc.mime_type ?? null };
  if ((doc.size_bytes ?? 0) > READ_MAX_BYTES) return none;
  const bytes = await readDocumentFile(admin, groupId, doc).catch(
    (e: unknown) => {
      reportError(
        "[documents] could not open a new file",
        e instanceof Error ? e.message : String(e),
      );
      return null;
    },
  );
  if (!bytes || bytes.byteLength > READ_MAX_BYTES) return none;
  // A generic or missing type is sniffed from the file's first bytes.
  const stored =
    doc.mime_type && doc.mime_type !== "application/octet-stream"
      ? doc.mime_type
      : null;
  const mimeType =
    stored ?? documentMimeFromBytes(new Uint8Array(bytes.slice(0, 16)));
  if (mimeType === "application/pdf") {
    const { extractPdfTextPages, extractImagesFromPdf } =
      await import("@/lib/pdf-server");
    const pdf = await within(
      extractPdfTextPages(bytes, READ_PAGES),
      PDF_TIMEOUT_MS,
    );
    const text = pdf ? tidyExtractedText(pdf.text) : "";
    if (text) return { text, images: [], mimeType };
    // A PDF that ran out of time is not read again as pictures: the request has 60 s in all.
    if (!pdf) return { ...none, mimeType };
    const scans =
      (await within(extractImagesFromPdf(bytes), PDF_TIMEOUT_MS)) ?? [];
    return { text: null, images: scans.slice(0, SCAN_IMAGES), mimeType };
  }
  if (
    mimeType &&
    MODEL_IMAGE_TYPES.has(mimeType) &&
    bytes.byteLength <= IMAGE_MAX_BYTES
  ) {
    return {
      text: null,
      images: [
        `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`,
      ],
      mimeType,
    };
  }
  return { ...none, mimeType };
}
