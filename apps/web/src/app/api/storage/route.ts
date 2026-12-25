import { NextResponse } from "next/server";
import { DOCUMENT_ACCEPTED_TYPES, DOCUMENTS_BUCKET, SIGNED_URL_TTL_SECONDS } from "@homeup/core";
import { documentUploadRefusal } from "@/lib/document-files";
import { fileGate, UPLOAD_URL_TTL_SECONDS } from "@/lib/files/gate";
import { isFileKind } from "@/lib/files/kinds";
import { householdOfPath } from "@/lib/files/moved";
import { groupIdFromPath, isUuid, safePathParts } from "@/lib/files/paths";
import { removeFiles } from "@/lib/files/previews";
import { defaultStores } from "@/lib/files/store";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refuse, sessionRoute } from "@/lib/api-route";

// Hosted file access for both apps (.docs/r2-storage.md), through the file
// gate (lib/files/gate.ts), which checks the row that owns each file.
//
// Two request shapes:
//   - By item: { op, kind, id, index? } to view or delete, and
//     { op: "upload", kind, groupId, itemId, filename, mimeType, sizeBytes }
//     to upload. The gate names the path. Answers { url } / { ok } /
//     { path, url, headers, store }, or an error with 400 or 404.
//   - By path, from apps that predate the gate (documents only): { op,
//     bucket, path }. The path is only used to find the document row, and
//     the gate checks that row. Answers { provider: "r2" | "supabase" |
//     "refused" } as before, so those apps keep working unchanged.

type Op = "upload" | "view" | "delete";

interface Body {
  op?: Op;
  kind?: unknown;
  id?: unknown;
  index?: unknown;
  groupId?: unknown;
  itemId?: unknown;
  filename?: unknown;
  bucket?: string;
  path?: string;
  paths?: unknown;
  v?: unknown;
  mimeType?: string;
  sizeBytes?: number;
}

type Admin = SupabaseClient;

const bad = (error: string, status = 400) => refuse(status, error);

// "gate: true" tells the apps the gate said no, unlike the plain 404 of a
// server that has no /api/storage route at all (core file-gate-client.ts).
const notFound = () => refuse(404, "Not found", { gate: true });

export const POST = sessionRoute({ onError: storageFailed }, async ({ userId, admin, request, jsonOrNull }) => {
  const body = await jsonOrNull<Body>();
  if (!body) return bad("Invalid JSON");
  const { op } = body;
  if (op !== "upload" && op !== "view" && op !== "delete") return bad("Unknown op");
  if (body.kind !== undefined) return byItem(admin, userId, op, body, request.headers.get("origin") ?? undefined);
  if (body.v === 2) return byFile(admin, userId, op, body);
  return byPath(admin, userId, op, body);
});

function storageFailed(): Response {
  return bad("Storage is unavailable right now.", 502);
}

async function byItem(admin: Admin, userId: string, op: Op, body: Body, origin?: string) {
  const { kind } = body;
  if (!isFileKind(kind)) return bad("Unknown kind of file");
  const gate = fileGate(admin, userId);

  if (op === "upload") {
    const res = await gate.upload(kind, {
      groupId: String(body.groupId ?? ""),
      itemId: String(body.itemId ?? ""),
      filename: typeof body.filename === "string" ? body.filename : "file",
      mimeType: String(body.mimeType ?? ""),
      sizeBytes: Number(body.sizeBytes),
      origin,
    });
    if (!res.ok) return refuse(res.status, res.error, { refused: res.status === 400 });
    return NextResponse.json({ path: res.path, url: res.url, headers: res.headers, store: res.store });
  }

  if (typeof body.id !== "string") return bad("id is required");
  const index = typeof body.index === "number" && Number.isInteger(body.index) && body.index >= 0 ? body.index : undefined;
  const ref = { id: body.id, index };
  if (op === "view") {
    const url = await gate.view(kind, ref);
    return url ? NextResponse.json({ url }) : notFound();
  }
  return (await gate.remove(kind, ref)) ? NextResponse.json({ ok: true }) : notFound();
}

const MAX_PATHS = 200;

/**
 * Current apps naming a file by bucket and path ({ v: 2 }). The gate finds
 * every row that names the path and checks each one, so the path is only a
 * lookup. Works on every server: the gate signs from R2 or Supabase.
 */
async function byFile(admin: Admin, userId: string, op: Op, body: Body) {
  const { bucket } = body;
  if (typeof bucket !== "string" || !bucket) return bad("bucket is required");
  const gate = fileGate(admin, userId);
  if (op === "view") {
    const paths = Array.isArray(body.paths) ? body.paths : [body.path];
    if (!paths.length || paths.length > MAX_PATHS || !paths.every((p) => typeof p === "string" && p)) return bad("paths are required");
    const urls = await gate.viewPaths(bucket, paths as string[]);
    if (!Array.isArray(body.paths)) {
      const url = urls.get(paths[0] as string);
      return url ? NextResponse.json({ url }) : notFound();
    }
    return NextResponse.json({ urls: Object.fromEntries(urls) });
  }
  if (op === "delete") {
    if (typeof body.path !== "string") return bad("path is required");
    return (await gate.removePath(bucket, body.path)) ? NextResponse.json({ ok: true }) : notFound();
  }
  return bad("Upload names its item: send kind, groupId and itemId");
}

/** Apps from before the gate: documents by path. The path only finds the row; the gate decides. */
async function byPath(admin: Admin, userId: string, op: Op, body: Body) {
  const { bucket, path } = body;
  if (!bucket || !path) return bad("bucket and path are required");

  const stores = defaultStores(admin);
  // No S3 store (self-host): these apps then use Supabase Storage and its bucket rules directly.
  if (stores.primary.name !== "s3") return NextResponse.json({ provider: "supabase", r2: false });
  if (bucket !== DOCUMENTS_BUCKET) return NextResponse.json({ provider: "supabase" });

  // A new file goes in the folder the path names; one that is there may have changed household.
  const groupId = op === "upload" ? groupIdFromPath(path) : await householdOfPath(admin, path);
  if (!groupId) return bad("Invalid path");
  const gate = fileGate(admin, userId, stores);
  const key = `${DOCUMENTS_BUCKET}/${path}`;

  const { data: rows, error } = await admin.from("documents").select("id, deleted").eq("group_id", groupId).eq("storage_path", path);
  if (error) throw new Error(`documents: ${error.message}`);
  const named = (rows ?? []) as { id: string; deleted: boolean }[];
  // The gate checks every row that names the file, so any live row will do.
  let open = false;
  for (const row of named.filter((r) => !r.deleted)) {
    if (await gate.find("document", { id: row.id })) {
      open = true;
      break;
    }
  }

  if (op === "view") {
    if (!open) return notFound();
    if (!(await stores.primary.exists(key))) return NextResponse.json({ provider: "supabase" });
    return NextResponse.json({ provider: "r2", url: await stores.primary.viewUrl(key, SIGNED_URL_TTL_SECONDS) });
  }

  if (op === "delete") {
    // An app cleans up an upload whose row failed to save: no row names the
    // file and no document has the id in its folder name. Any other file
    // goes through the gate, so an edited row can't free someone's file.
    if (!open && !(named.length === 0 && (await isLeftover(admin, groupId, userId, path)))) return notFound();
    // The Supabase copy is the app's to delete (.docs/r2-storage.md).
    await removeFiles({ primary: stores.primary, fallback: null }, [key]);
    return NextResponse.json({ provider: "r2", ok: true });
  }

  // Upload to the path the app chose: only a new file in the person's own
  // household folder ("<household>/<document id>/<file>"), never over one
  // that exists.
  const parts = safePathParts(path);
  if (!parts || parts.length !== 3 || !isUuid(parts[1])) return bad("Invalid path");
  if (!(await isMember(admin, groupId, userId))) return notFound();
  const { mimeType, sizeBytes } = body;
  if (!mimeType || !(DOCUMENT_ACCEPTED_TYPES as readonly string[]).includes(mimeType)) {
    return bad("Only images (JPG, PNG, WebP) or PDF files are allowed.");
  }
  if (typeof sizeBytes !== "number" || !Number.isInteger(sizeBytes) || sizeBytes <= 0) return bad("Invalid file size.");
  if (named.length > 0 || (await stores.primary.exists(key))) return bad("That file already exists.", 409);
  // Each household's cap comes from its plan (packages/core/src/entitlements.ts).
  const refusal = await documentUploadRefusal(admin, groupId, sizeBytes);
  if (refusal) return NextResponse.json({ provider: "refused", error: refusal });
  const { url, headers } = await stores.primary.uploadUrl(key, mimeType, sizeBytes, UPLOAD_URL_TTL_SECONDS);
  return NextResponse.json({ provider: "r2", url, headers });
}

/** A file in the person's household folder whose document was never saved. */
async function isLeftover(admin: Admin, groupId: string, userId: string, path: string): Promise<boolean> {
  const parts = safePathParts(path);
  if (!parts || parts.length !== 3 || !isUuid(parts[1])) return false;
  if (!(await isMember(admin, groupId, userId))) return false;
  const { data } = await admin.from("documents").select("id").eq("id", parts[1]).maybeSingle();
  return !data;
}

async function isMember(admin: Admin, groupId: string, userId: string): Promise<boolean> {
  const { data } = await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", userId).maybeSingle();
  return !!data;
}
