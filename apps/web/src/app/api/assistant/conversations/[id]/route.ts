import { assistantErrorResponse, conversationMessages, findConversation, pendingCounts, toConversation } from "@/lib/assistant/service";
import { markConversationRead } from "@/lib/assistant/reads";
import { assistantRoute } from "@/lib/assistant/route";

/** A stored created_at, as the messages carry it. */
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/;

// HOUP-443: one conversation's messages (`before` pages back through a long one); renaming, pinning, archiving or deleting
// your own, and taking a delete back (`deleted: false`).
export const GET = assistantRoute<{ id: string }>({}, async (ctx) => {
  const { id } = ctx.params;
  const before = ctx.query.get("before");
  if (before && !TIMESTAMP.test(before)) return assistantErrorResponse(400, "before must be a message's created_at");
  // All three reads at once; the messages are only returned once the access check passes.
  const [conversation, pending, page] = await Promise.all([
    findConversation(ctx, id),
    pendingCounts(ctx, [id]),
    conversationMessages(ctx, id, { before }),
  ]);
  if (!conversation) return assistantErrorResponse(404, "Not found");
  // Opening a conversation reads it.
  await markConversationRead(ctx, conversation.id);
  return {
    conversation: toConversation(conversation, pending.get(conversation.id) ?? 0),
    ...page,
  };
});

export const PATCH = assistantRoute<{ id: string }>({}, async (ctx) => {
  const { id } = ctx.params;
  const body = await ctx.json<{ title?: unknown; pinned?: unknown; deleted?: unknown; archived?: unknown }>();
  // Undo after a delete: the chat is gone from every list, so look it up as it was.
  if (body.deleted === false) {
    const { data, error } = await ctx.admin
      .from("assistant_conversations")
      .update({ deleted: false })
      .eq("id", id)
      .eq("group_id", ctx.groupId)
      .eq("owner_id", ctx.userId)
      .neq("kind", "household")
      .select("id");
    if (error) return assistantErrorResponse(500, error.message);
    if (!data?.length) return assistantErrorResponse(404, "Not found");
  }
  const conversation = await findConversation(ctx, id);
  // The household thread belongs to everyone, so nobody renames, archives or deletes it.
  if (!conversation || conversation.kind === "household") return assistantErrorResponse(404, "Not found");
  const patch: Record<string, unknown> = {};
  if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 80);
  if (typeof body.pinned === "boolean") patch.pinned = body.pinned;
  if (body.deleted === true) patch.deleted = true;
  if (typeof body.archived === "boolean") patch.archived_at = body.archived ? new Date().toISOString() : null;
  // Keeping a quick ask turns it into a chat that never closes.
  if (body.pinned === true && conversation.kind === "quick") Object.assign(patch, { kind: "chat", closes_at: null });
  if (Object.keys(patch).length) {
    const { error } = await ctx.admin.from("assistant_conversations").update(patch).eq("id", id).eq("owner_id", ctx.userId);
    if (error) return assistantErrorResponse(500, error.message);
  }
  return { ok: true };
});
