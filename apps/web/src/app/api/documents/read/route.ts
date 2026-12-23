import { readFiledDocument, requestedDocument } from "@/lib/ai/filed-document";
import { memberRoute, refuse } from "@/lib/api-route";
import { toolData } from "@/lib/mcp/tool-data";

// HOUP-1054: reads a file just added to Documents and answers what it should
// be filed as (core FileReadResult). The household's Assistant model reads it
// when the household may use one; otherwise, or when the model fails, the
// rules guess answers, now with the PDF's text. Nothing is written here: the
// app applies the answer to the row (core readingPatch), so an edit made
// while the file was read stays. Only the person who added the file may ask,
// and the file is read under the same rule as every other read (a Just me
// file only for its owner).
export const maxDuration = 60;

export const POST = memberRoute({ modules: ["documents"], noHousehold: { status: 404, error: "No household" } }, async ({ userId, admin, groupId, json }) => {
  const body = await json<{ id?: unknown; folderId?: unknown }>();
  const db = toolData(admin, { userId, groupId, shared: false });
  const doc = await requestedDocument(db, body.id);
  if (doc instanceof Response) return doc;
  if (doc.uploaded_by !== userId) return refuse(404, "No such document");
  const droppedFolderId = typeof body.folderId === "string" ? body.folderId : null;
  return (await readFiledDocument({ admin, db, userId, groupId, doc, droppedFolderId })).read;
});
