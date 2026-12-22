import { NextResponse } from "next/server";
import {
  fileGuessHistory,
  guessFileFields,
  mergeFileReading,
  reportError,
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
import { documentContents } from "@/lib/document-contents";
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  const { text, images, mimeType } = await documentContents(admin, groupId, doc);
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
