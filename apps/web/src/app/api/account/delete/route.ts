import { reportError } from "@homeup/core";
import { authGateway } from "@homeup/core";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSessionUser } from "@/lib/supabase/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { apartmentPhotoPath, documentBucket, type DocumentSource } from "@homeup/core";
import { homePhotoGroups, isLegacyPdfPath } from "@/lib/files/kinds";
import { safePathParts } from "@/lib/files/paths";
import { serverFiles } from "@/lib/files/server-files";
import { isDemoUser } from "@/lib/demo-account/reset";

// Deletes the signed-in person's account (Play Store: in the app and on the
// web page /delete-account). prepare_account_deletion hands each shared
// household on, with what the person added, and deletes the households they
// had alone; the auth admin delete then removes the account, and its own rows
// (comments, settings, tokens, connections) go with it by cascade. Files of
// the deleted households are removed last; a file that can't be removed is
// logged and never stops the delete.
//
// The body must say { confirm: "delete" }, so a stray POST can't do it.

// Each keeps its files under <household id>/; home search photos can also
// sit under the uploader's id or in pdf-extracts/, found through their rows.
const BUCKETS = ["documents", "cost-documents", "assistant-photos", "apartment-photos", "recipe-photos"];

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  if (isDemoUser(user.id)) return NextResponse.json({ error: "The demo account can't be deleted" }, { status: 403 });

  // JSON only: a cross-site form can send a text/plain body with the same
  // words, but not this content type without a CORS preflight.
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ error: "Send JSON" }, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  if (body?.confirm !== "delete") return NextResponse.json({ error: "Confirm the delete" }, { status: 400 });

  const admin = createAdminClient();

  // Files the going households' rows name outside their own folders (older
  // home search photos), read before the rows cascade away.
  const { data: plan, error: planError } = await admin.rpc("account_deletion_plan_for", { p_user: user.id });
  if (planError) return NextResponse.json({ error: "Could not read your households" }, { status: 500 });
  const goingIds = ((plan ?? []) as { group_id: string; outcome: string }[]).filter((r) => r.outcome === "deleted").map((r) => r.group_id);
  let homePhotoPaths: string[] = [];
  try {
    if (goingIds.length > 0) homePhotoPaths = await homePhotoPathsOf(admin, goingIds);
  } catch (e) {
    reportError("[account/delete] could not read home search photos:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not read your households" }, { status: 500 });
  }

  // HOUP-851: the person's own "Just me" files leave with them, also from
  // households that stay. Their rows go with the account; their bytes here.
  const { data: justMeRows, error: justMeError } = await admin
    .from("documents")
    .select("storage_path, source")
    .eq("uploaded_by", user.id)
    .eq("private", true);
  if (justMeError) return NextResponse.json({ error: "Could not read your files" }, { status: 500 });
  const { data: justMeReceipts, error: receiptError } = await admin
    .from("cost_documents")
    .select("storage_path")
    .eq("uploaded_by", user.id)
    .eq("private", true);
  if (receiptError) return NextResponse.json({ error: "Could not read your files" }, { status: 500 });
  const justMeFiles = [
    ...((justMeRows ?? []) as { storage_path: string; source: DocumentSource }[]).map((r) => ({ bucket: documentBucket(r.source), path: r.storage_path })),
    ...((justMeReceipts ?? []) as { storage_path: string }[]).map((r) => ({ bucket: "cost-documents", path: r.storage_path })),
  ];

  const { data: deleted, error: prepError } = await admin.rpc("prepare_account_deletion", { p_user: user.id });
  if (prepError) {
    reportError("[account/delete] prepare failed:", prepError.message);
    return NextResponse.json({ error: "Could not delete your account" }, { status: 500 });
  }

  const { error: deleteError } = await authGateway.admin.deleteUser(admin, user.id);
  if (deleteError) {
    reportError("[account/delete] auth delete failed:", deleteError.message);
    return NextResponse.json({ error: "Could not delete your account" }, { status: 500 });
  }

  await removeHouseholdFiles(admin, (deleted ?? []) as string[], homePhotoPaths).catch((err) =>
    reportError("[account/delete] file cleanup failed:", err)
  );
  for (const f of justMeFiles) {
    await serverFiles(admin).remove(f.bucket, [f.path]).catch((err) =>
      reportError("[account/delete] could not remove a Just me file:", err instanceof Error ? err.message : err)
    );
  }

  return NextResponse.json({ ok: true });
}

async function removeHouseholdFiles(admin: SupabaseClient, groupIds: string[], homePhotoPaths: string[]) {
  const files = serverFiles(admin);
  for (const groupId of groupIds) {
    for (const bucket of BUCKETS) {
      try {
        await files.remove(bucket, await files.list(bucket, groupId));
        // Listing PDF pictures sit in "pdf-extracts/<household>/".
        if (bucket === "apartment-photos") await files.remove(bucket, await files.list(bucket, `pdf-extracts/${groupId}`));
      } catch (e) {
        reportError(`[account/delete] could not remove files in ${bucket}:`, e instanceof Error ? e.message : e);
      }
    }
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
  const { data: photos } = await admin.from("photos").select("storage_path").in("apartment_id", [...homeIds]);
  const going = new Set(groupIds);
  const out = new Set<string>();
  for (const row of (photos ?? []) as { storage_path: string | null }[]) {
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
