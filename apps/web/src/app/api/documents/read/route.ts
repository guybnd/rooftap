import { NextResponse } from "next/server";
import {
  documentMimeFromBytes,
  fileGuessHistory,
  guessFileFields,
  mergeFileReading,
  reportError,
  tidyExtractedText,
  type Document,
  type DocumentFolder,
  type FileReading,
} from "@homeup/core";
import {
  AiBlockedError,
  memberGroupId,
  recordAiRead,
  resolveAiKey,
} from "@/lib/ai/access";
import { readDocumentWithModel } from "@/lib/ai/document-reader";
import { readDocumentFile } from "@/lib/document-files";
import { toolData } from "@/lib/mcp/tool-data";
import { personToday } from "@/lib/mcp/tool-kit";
import { requireModules } from "@/lib/server-modules";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

// HOUP-1054: reads a file just added to Documents and answers what it should
// be filed as (core FileReadResult). The household's Assistant model reads it
// when the household may use one; otherwise, or when the model fails, the
// rules guess answers, now with the PDF's text. Nothing is written here: the
// app applies the answer to the row (core readingPatch), so an edit made
// while the file was read stays. Only the person who added the file may ask,
// and the file is read under the same rule as every other read (a Just me
// file only for its owner).
export const maxDuration = 60;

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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const off = await requireModules(user.id, "documents");
  if (off) return off;

  const body = (await request.json().catch(() => ({}))) as {
    id?: unknown;
    folderId?: unknown;
  };
  if (typeof body.id !== "string" || !UUID.test(body.id))
    return NextResponse.json(
      { error: "A document id is required" },
      { status: 400 },
    );

  const admin = createAdminClient();
  const groupId = await memberGroupId(admin, user.id);
  if (!groupId)
    return NextResponse.json({ error: "No household" }, { status: 404 });
  const db = toolData(admin, { userId: user.id, groupId, shared: false });
  const doc = await db.row<Document>("documents", body.id);
  if (!doc || doc.uploaded_by !== user.id)
    return NextResponse.json({ error: "No such document" }, { status: 404 });

  const [folderRows, docs, today] = await Promise.all([
    db.rows<DocumentFolder>("document_folders"),
    db.rows<Document>("documents"),
    personToday(admin, user.id),
  ]);
  const folders = folderRows.map((f) => ({ id: f.id, name: f.name }));
  const dropped =
    typeof body.folderId === "string" &&
    folders.some((f) => f.id === body.folderId)
      ? body.folderId
      : null;
  const history = fileGuessHistory(
    docs
      .filter((d) => d.id !== doc.id)
      .map((d) => ({
        filename: d.filename,
        docType: d.doc_type,
        folderId: d.folder_id,
        tags: d.tags,
        createdAt: d.created_at,
        legacy: false,
        private: !!d.private,
      })),
    { justMe: !!doc.private },
  );

  const { text, images, mimeType } = await fileContents(admin, groupId, doc);
  const guess = guessFileFields({
    filename: doc.filename,
    mimeType,
    text,
    folderId: dropped,
    folders,
    history,
    today,
  });

  let reading: FileReading | null = null;
  if (text || images.length) {
    try {
      const key = await resolveAiKey(user.id, "document", admin);
      reading = await readDocumentWithModel(
        { filename: doc.filename, text, images, folders, today },
        key,
      );
      await recordAiRead(key, admin);
    } catch (e) {
      // No model for this household, or it failed: the rules answer alone.
      if (!(e instanceof AiBlockedError))
        reportError(
          "[documents] could not read a new file",
          e instanceof Error ? e.message : String(e),
        );
    }
  }
  return NextResponse.json(
    mergeFileReading(guess, reading, { droppedFolderId: dropped, folders }),
  );
}

/** The file's text and pictures to read, empty when it is missing, too big or neither a PDF nor a picture. */
async function fileContents(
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
