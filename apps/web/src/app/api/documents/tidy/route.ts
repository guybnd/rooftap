import { tidySuggestion } from "@homeup/core";
import { readFiledDocument, requestedDocument } from "@/lib/ai/filed-document";
import { memberRoute } from "@/lib/api-route";
import { toolData } from "@/lib/mcp/tool-data";

// HOUP-1132: Tidy. Reads one file that is already in Documents and suggests a
// name, a type, tags, a date and a folder (core TidySuggestion). One file per
// request, so a run shows each answer as it comes and never outlives a
// request. Nothing is written here: the app decides what of the answer is a
// change and keeps what the file held for Undo (core tidy.ts). Any file the
// person may open can be asked about; a Just me file only by its owner.
export const maxDuration = 60;

/** New folder names a run may send back as context, and how much of each is read. */
const NAMES_MAX = 20;
const NAME_CHARS = 30;
/** Most of what a person can say about one file. */
const TELL_CHARS = 500;

export const POST = memberRoute({ modules: ["documents"], noHousehold: { status: 404, error: "No household" } }, async ({ userId, admin, groupId, json }) => {
  const body = await json<{ id?: unknown; newFolders?: unknown; tell?: unknown }>();
  const db = toolData(admin, { userId, groupId, shared: false });
  const doc = await requestedDocument(db, body.id);
  if (doc instanceof Response) return doc;
  const names = Array.isArray(body.newFolders) ? body.newFolders.filter((n): n is string => typeof n === "string") : [];
  // Everyone in the household sees a folder's name, so a Just me file never names a new one.
  const newFolders = doc.private ? undefined : names.slice(0, NAMES_MAX).map((n) => n.replace(/\s+/g, " ").slice(0, NAME_CHARS));
  const tell = typeof body.tell === "string" ? body.tell.replace(/\s+/g, " ").trim().slice(0, TELL_CHARS) : "";
  const { read, newFolder } = await readFiledDocument({ admin, db, userId, groupId, doc, newFolders, tell });
  return tidySuggestion(read, newFolder);
});
