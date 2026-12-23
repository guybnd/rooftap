import { planFolderPath, type DocumentFolder } from "@homeup/core";
import type { ToolData } from "@/lib/mcp/tool-data";

/**
 * The Documents folder at a path of names, root first, making the ones that
 * don't exist yet. One call at a time per household plans and makes its
 * folders, so two calls in one turn share a new folder instead of making two.
 */
export function makeFolderPath(db: ToolData, names: readonly string[]): Promise<{ folderId: string | null; made: string[] }> {
  const { userId, groupId } = db.viewer;
  return oneAtATime(groupId, async () => {
    const plan = planFolderPath(await db.rows<DocumentFolder>("document_folders"), names);
    let parent = plan.parentId;
    for (const name of plan.missing) {
      const folder = crypto.randomUUID();
      await db.insert("document_folders", { id: folder, name, parent_id: parent, created_by: userId });
      parent = folder;
    }
    return { folderId: parent, made: plan.missing };
  });
}

/** Runs one household's folder work after the previous call's, in this server process. */
const folderQueues = new Map<string, Promise<unknown>>();
function oneAtATime<T>(groupId: string, work: () => Promise<T>): Promise<T> {
  const before = folderQueues.get(groupId) ?? Promise.resolve();
  // The next in line starts whether this one worked or not; its caller gets the error.
  const run = before.then(work, work);
  folderQueues.set(groupId, run);
  const leave = () => {
    if (folderQueues.get(groupId) === run) folderQueues.delete(groupId);
  };
  void run.then(leave, leave);
  return run;
}
