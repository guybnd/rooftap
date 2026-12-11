// HOUP-876: the tag push for comments on cost lines and setup items.
// Invoked by a DB trigger (pg_net, tg_notify_item_comment) on INSERT of a
// comment that tags someone: { type: "INSERT", table, record }. Each tagged
// person who is in the household and can see the item gets "<who> tagged
// you", which opens the item. To-do comments go through notify-task-comment.
import { createAdmin, requireServiceRole } from "../_shared/send-push.ts";
import { commentKind, sendCommentPushes, type CommentRecord } from "../_shared/comment-push.ts";

Deno.serve(async (req) => {
  const denied = requireServiceRole(req);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    const kind = commentKind(body?.table);
    const record = body?.record as CommentRecord | undefined;
    if (!kind || kind === "task" || !record?.id || !(record.mentions ?? []).length) {
      return Response.json({ ok: true, skipped: true });
    }
    const { sent, pruned } = await sendCommentPushes(createAdmin(), kind, record);
    return Response.json({ ok: true, sent, pruned });
  } catch (err) {
    console.error("notify-comment failed", err);
    return Response.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
});
