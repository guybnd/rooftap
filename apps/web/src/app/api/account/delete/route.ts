import { reportError } from "@homeup/core";
import { authGateway } from "@homeup/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apartmentPhotoPath, documentBucket, readAllRows, type DocumentSource } from "@homeup/core";
import { homePhotoGroups, isLegacyPdfPath } from "@/lib/files/kinds";
import { householdOfPath, movedInto } from "@/lib/files/moved";
import { safePathParts } from "@/lib/files/paths";
import { serverFiles } from "@/lib/files/server-files";
import { isDemoUser } from "@/lib/demo-account/reset";
import { refuse, sessionRoute } from "@/lib/api-route";

// Deletes the signed-in person's account (Play Store: in the app and on the
// web page /delete-account). prepare_account_deletion hands each shared
// household on, with what the person added, and deletes the households they
// had alone; the auth admin delete then removes the account, and its own rows
// (comments, settings, tokens, connections) go with it by cascade. Files of
// the deleted households are removed last; a file that can't be removed is
// logged and never stops the delete.
//
// The body must say { confirm: "delete" }, so a stray POST can't do it.

// Each keeps its files under <household id>/, or under the id of a household
// someone moved in from (files/moved.ts); home search photos can also sit under the uploader's id or in pdf-extracts/, found through their rows.
const BUCKETS = ["documents", "cost-documents", "assistant-photos", "apartment-photos", "recipe-photos"];

export const POST = sessionRoute({}, async (req) => {
  const { userId, request, json } = req;
  if (isDemoUser(userId)) return refuse(403, "The demo account can't be deleted");

  // JSON only: a cross-site form can send a text/plain body with the same
  // words, but not this content type without a CORS preflight.
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return refuse(415, "Send JSON");
  }
  if ((await json()).confirm !== "delete") return refuse(400, "Confirm the delete");

  const { admin } = req;
  // Files the going households' rows name outside their own folders (older
  // home search photos), read before the rows cascade away.
  const { data: plan, error: planError } = await admin.rpc("account_deletion_plan_for", { p_user: userId });
  if (planError) return refuse(500, "Could not read your households");
  const goingIds = ((plan ?? []) as { group_id: string; outcome: string }[]).filter((r) => r.outcome === "deleted").map((r) => r.group_id);
  let homePhotoPaths: string[] = [];
  let moved: { folders: string[]; files: string[] } = { folders: [], files: [] };
  try {
    moved = await movedInto(admin, goingIds);
    if (goingIds.length > 0) homePhotoPaths = await homePhotoPathsOf(admin, goingIds);
  } catch (e) {
    reportError("[account/delete] could not read home search photos:", e instanceof Error ? e.message : e);
    return refuse(500, "Could not read your households");
  }

  // HOUP-851: the person's own "Just me" files leave with them, also from
  // households that stay. Their rows go with the account; their bytes here.
  const { data: justMeRows, error: justMeError } = await readAllRows<{ storage_path: string; source: DocumentSource }>(() =>
    admin.from("documents").select("id, storage_path, source").eq("uploaded_by", userId).eq("private", true),
  );
  if (justMeError) return refuse(500, "Could not read your files");
  const { data: justMeReceipts, error: receiptError } = await readAllRows<{ storage_path: string }>(() =>
    admin.from("cost_documents").select("id, storage_path").eq("uploaded_by", userId).eq("private", true),
  );
  if (receiptError) return refuse(500, "Could not read your files");
  const justMeFiles = [
    ...(justMeRows ?? []).map((r) => ({ bucket: documentBucket(r.source), path: r.storage_path })),
    ...(justMeReceipts ?? []).map((r) => ({ bucket: "cost-documents", path: r.storage_path })),
  ];

  const { data: deleted, error: prepError } = await admin.rpc("prepare_account_deletion", { p_user: userId });
  if (prepError) {
    reportError("[account/delete] prepare failed:", prepError.message);
    return refuse(500, "Could not delete your account");
  }

  const { error: deleteError } = await authGateway.admin.deleteUser(admin, userId);
  if (deleteError) {
    reportError("[account/delete] auth delete failed:", deleteError.message);
    return refuse(500, "Could not delete your account");
  }

  await removeHouseholdFiles(admin, (deleted ?? []) as string[], homePhotoPaths, moved).catch((err) =>
    reportError("[account/delete] file cleanup failed:", err)
  );
  for (const f of justMeFiles) {
    await serverFiles(admin).remove(f.bucket, [f.path]).catch((err) =>
      reportError("[account/delete] could not remove a Just me file:", err instanceof Error ? err.message : err)
    );
  }

  return { ok: true };
});

async function removeHouseholdFiles(
  admin: SupabaseClient,
  groupIds: string[],
  homePhotoPaths: string[],
  moved: { folders: string[]; files: string[] }
) {
  if (groupIds.length === 0) return;
  const files = serverFiles(admin);
  // Someone who left may have taken files along: those now belong to a household
  // that stays. A file that came from elsewhere is nobody's by now (null).
  const stillHere = async (paths: string[]) => {
    const out: string[] = [];
    for (const p of paths) {
      const home = await householdOfPath(admin, p);
      if (home === null || groupIds.includes(home)) out.push(p);
    }
    return out;
  };
  for (const folder of new Set([...groupIds, ...moved.folders])) {
    for (const bucket of BUCKETS) {
      try {
        await files.remove(bucket, await stillHere(await files.list(bucket, folder)));
        // Listing PDF pictures sit in "pdf-extracts/<household>/".
        if (bucket === "apartment-photos") await files.remove(bucket, await stillHere(await files.list(bucket, `pdf-extracts/${folder}`)));
      } catch (e) {
        reportError(`[account/delete] could not remove files in ${bucket}:`, e instanceof Error ? e.message : e);
      }
    }
  }
  // A single file someone brought names no bucket, and a path is only in one.
  for (const bucket of moved.files.length ? BUCKETS : []) {
    await files.remove(bucket, moved.files).catch((e) =>
      reportError(`[account/delete] could not remove moved files in ${bucket}:`, e instanceof Error ? e.message : e)
    );
  }
  await files.remove("apartment-photos", homePhotoPaths).catch((e) =>
    reportError("[account/delete] could not remove home search photos:", e instanceof Error ? e.message : e)
  );
}

/**
 * Stored home search photos of the going households that sit outside a
 * "<household>/" folder: uploads under the uploader's id, and listing PDF
 * pictures (rows hold the bucket's link). A file is only taken when its
 * path ties it to one of these homes or households, or, for older listing
 * PDF pictures, when no other household's row names it.
 */
async function homePhotoPathsOf(admin: SupabaseClient, groupIds: string[]): Promise<string[]> {
  const { data: homes } = await admin.from("apartments").select("id").in("group_id", groupIds);
  const homeIds = new Set(((homes ?? []) as { id: string }[]).map((h) => h.id));
  if (homeIds.size === 0) return [];
  const { data: photos, error } = await readAllRows<{ storage_path: string | null }>(() =>
    admin.from("photos").select("id, storage_path").in("apartment_id", [...homeIds]),
  );
  if (error) throw new Error(error.message);
  const going = new Set(groupIds);
  const out = new Set<string>();
  for (const row of photos ?? []) {
    const path = apartmentPhotoPath(row.storage_path ?? "");
    const parts = path ? safePathParts(path) : null;
    if (!path || !parts) continue;
    if (parts.length === 3 && homeIds.has(parts[1])) out.add(path);
    else if (parts.length === 3 && parts[0] === "pdf-extracts" && going.has(parts[1])) out.add(path);
    else if (isLegacyPdfPath(path)) {
      const groups = await homePhotoGroups(admin as never, path);
      if (groups.size > 0 && [...groups].every((g) => going.has(g))) out.add(path);
    }
  }
  return [...out];
}
