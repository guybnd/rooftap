import {
  fileGuessHistory,
  guessFileFields,
  mergeFileReading,
  reportError,
  type Document,
  type DocumentFolder,
  type FileReadResult,
  type FileReading,
} from "@homeup/core";
import { refuse } from "@/lib/api-answer";
import { AiBlockedError, recordAiRead, resolveAiKey } from "@/lib/ai/access";
import { readDocumentWithModel } from "@/lib/ai/document-reader";
import { documentContents } from "@/lib/document-contents";
import type { toolData } from "@/lib/mcp/tool-data";
import { personToday } from "@/lib/mcp/tool-kit";
import type { createAdminClient } from "@/lib/supabase/admin";

// Reads one file of Documents and says what it should be filed as: the rules
// first (its name, what the household did before, the PDF's text), then the
// household's Assistant model over them when it may use one. Shared by the
// read of a new file (/api/documents/read) and Tidy (/api/documents/tidy).
// Writes nothing. The caller has checked that the person may see `doc`, and
// `db` holds only rows they may see.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The document a request names, or the refusal: 400 for no id, 404 for one this person may not see. */
export async function requestedDocument(db: ReturnType<typeof toolData>, id: unknown): Promise<Document | Response> {
  if (typeof id !== "string" || !UUID.test(id)) return refuse(400, "A document id is required");
  return (await db.row<Document>("documents", id)) ?? refuse(404, "No such document");
}

interface FiledDocumentArgs {
  admin: ReturnType<typeof createAdminClient>;
  db: ReturnType<typeof toolData>;
  userId: string;
  groupId: string;
  doc: Document;
  /** The folder the person dropped it into, which the answer keeps. */
  droppedFolderId?: string | null;
  /** Set when the model may name a folder to make: the names suggested so far. */
  newFolders?: string[];
  /** What the person said about the file ("call it Mazda rego"). */
  tell?: string;
}

export async function readFiledDocument({ admin, db, userId, groupId, doc, droppedFolderId, newFolders, tell }: FiledDocumentArgs): Promise<{ read: FileReadResult; newFolder: string | null }> {
  const [folderRows, docs, today] = await Promise.all([
    db.rows<DocumentFolder>("document_folders"),
    db.rows<Document>("documents"),
    personToday(admin, userId),
  ]);
  const folders = folderRows.map((f) => ({ id: f.id, name: f.name }));
  const dropped = droppedFolderId && folders.some((f) => f.id === droppedFolderId) ? droppedFolderId : null;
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
  const guess = guessFileFields({ filename: doc.filename, mimeType, text, folderId: dropped, folders, history, today });

  let reading: FileReading | null = null;
  // Told in words, the model can answer from the file's name alone.
  if (text || images.length || tell) {
    try {
      const key = await resolveAiKey(userId, "document", admin);
      reading = await readDocumentWithModel({ filename: doc.filename, text, images, folders, today, ...(newFolders ? { newFolders } : {}), ...(tell ? { tell } : {}) }, key);
      await recordAiRead(key, admin);
    } catch (e) {
      // No model for this household, or it failed: the rules answer alone.
      if (!(e instanceof AiBlockedError)) reportError("[documents] could not read a file", e instanceof Error ? e.message : String(e));
    }
  }
  return { read: mergeFileReading(guess, reading, { droppedFolderId: dropped, folders, told: !!tell }), newFolder: reading?.newFolder ?? null };
}
