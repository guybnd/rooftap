import { itemLink, type Document, type DocumentEntityType, type DocumentLink } from "@homeup/core";
import type { ToolData } from "../tool-data";

// HOUP-835: the files linked to items (to-dos, policies), for the tools that
// list those items. Read through `db`, so a file is named only when the
// person may see it.

export interface LinkedFile {
  id: string;
  title: string;
  /** Opens the file in the app. */
  link: string;
  /** The file's own expiry date (YYYY-MM-DD), only when it has one. */
  expiry_date?: string;
}

/** Each item's linked files, newest link first. Items with none are left out. */
export async function linkedFiles(db: ToolData, entityType: DocumentEntityType, entityIds: readonly string[]): Promise<Map<string, LinkedFile[]>> {
  const out = new Map<string, LinkedFile[]>();
  if (entityIds.length === 0) return out;
  const links = await db.rows<DocumentLink>("document_links", (q) =>
    q.eq("entity_type", entityType).in("entity_id", [...entityIds]).order("created_at", { ascending: false }),
  );
  if (links.length === 0) return out;
  const docs = await db.rows<Document>("documents", (q) => q.in("id", [...new Set(links.map((l) => l.document_id))]));
  const byId = new Map(docs.map((d) => [d.id, d]));
  for (const l of links) {
    const d = byId.get(l.document_id);
    if (!d) continue;
    const list = out.get(l.entity_id) ?? [];
    list.push({ id: d.id, title: d.title || d.filename, link: itemLink("document", d.id), ...(d.expiry_date ? { expiry_date: d.expiry_date } : {}) });
    out.set(l.entity_id, list);
  }
  return out;
}
