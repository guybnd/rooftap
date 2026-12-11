// FLUX-128 Phase 2: "new comment" push, and since HOUP-876 the tag push.
// Invoked by a DB trigger (pg_net) on INSERT ON household_task_comments.
// People the comment tags (its `mentions`, if they can see the to-do) get
// "<who> tagged you"; everyone else on the to-do and every earlier commenter
// gets "New comment", never the writer. Request body mirrors the Supabase
// Database Webhook shape: { type: "INSERT", record: <new comment row> }.
// Modules (.docs/modules.md): sent only while the module that owns the task is
// on (a bill or document reminder's is Costs or Documents).
import { createAdmin, requireServiceRole } from "../_shared/send-push.ts";
import { sendCommentPushes, type CommentRecord } from "../_shared/comment-push.ts";

Deno.serve(async (req) => {
  const denied = requireServiceRole(req);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    const record = body?.record as CommentRecord | undefined;
    if (!record?.household_task_id) {
      return Response.json({ ok: true, skipped: true });
    }
    const { sent, pruned } = await sendCommentPushes(createAdmin(), "task", record);
    return Response.json({ ok: true, sent, pruned });
  } catch (err) {
    console.error("notify-task-comment failed", err);
    return Response.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
});
