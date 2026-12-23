import { UNDO_TOOLS, messageChanges, reportError, type AssistantChange } from "@homeup/core";
import { z } from "zod";
import { householdTools } from "@/lib/mcp/household-tools";
import { MCP_TOOL_BY_NAME } from "@/lib/mcp-tools";
import { findConversation, type AssistantContext } from "./service";

// HOUP-1056: Undo for one change an Assistant reply made. The opposite change
// (core changeUndo) is stored on the reply when the turn runs, so the server
// only ever runs what the reply holds, never what a request names. Only the
// person whose turn it was may take a change back, in a chat they can open,
// with a tool Undo is allowed to run (core UNDO_TOOLS), through the same
// household tools (and privacy rules) as every other change.

type Outcome = { ok: true; change: AssistantChange } | { ok: false; status: number; error: string };

export async function undoChange(ctx: AssistantContext, messageId: string, index: number): Promise<Outcome> {
  const { data } = await ctx.admin
    .from("assistant_messages")
    .select("id, role, user_id, conversation_id, proposal")
    .eq("id", messageId)
    .eq("group_id", ctx.groupId)
    .maybeSingle();
  const row = data as { id: string; role: string; user_id: string; conversation_id: string; proposal: { changes?: AssistantChange[]; items?: { changes?: AssistantChange[] }[] } | null } | null;
  if (!row || row.role !== "assistant" || row.user_id !== ctx.userId || !(await findConversation(ctx, row.conversation_id))) {
    return { ok: false, status: 404, error: "Not found" };
  }
  const change = messageChanges({ changes: row.proposal?.changes, proposal: row.proposal })[index];
  if (!change) return { ok: false, status: 404, error: "Not found" };
  if (change.undone) return { ok: true, change };
  const undo = change.undo;
  if (!undo || !UNDO_TOOLS.has(undo.tool)) return { ok: false, status: 400, error: "That change can't be undone here. Ask Rooftap to change it back." };
  const meta = MCP_TOOL_BY_NAME[undo.tool];
  if (!meta || !ctx.enabled.has(meta.module)) return { ok: false, status: 409, error: "That section is switched off in this household." };
  const tool = householdTools({ admin: ctx.admin, userId: ctx.userId, groupId: ctx.groupId, enabled: ctx.enabled }).find((t) => t.name === undo.tool);
  if (!tool) return { ok: false, status: 409, error: "That change can't be undone here." };
  // A tool with its own way back runs that, never itself again.
  const back = tool.undo ?? tool;
  const parsed = back.inputSchema ? z.object(back.inputSchema).safeParse(undo.args) : { success: true as const, data: {} };
  if (!parsed.success) return { ok: false, status: 400, error: "That change can't be undone here." };
  const result = await back.handler(parsed.data);
  if (result.isError) {
    const text = result.content.map((c) => c.text).join(" ");
    // The item is gone already (someone removed it): there is nothing left to take back.
    if (!/not found|isn't linked/i.test(text)) {
      reportError("[assistant] undo failed", text.slice(0, 300));
      return { ok: false, status: 502, error: "Rooftap couldn't undo that. Try again." };
    }
  }
  const undone = { ...change, undone: true };
  // The change is one the reply made itself, or one of an item the person approved.
  const mark = (list?: AssistantChange[]) => list?.map((c) => (c === change ? undone : c));
  const items = row.proposal?.items?.map((i) => (i.changes ? { ...i, changes: mark(i.changes) } : i));
  const { error } = await ctx.admin
    .from("assistant_messages")
    .update({ proposal: { ...row.proposal, ...(row.proposal?.changes ? { changes: mark(row.proposal.changes) } : {}), ...(items ? { items } : {}) } })
    .eq("id", row.id);
  if (error) reportError("[assistant] could not mark a change undone", error.message);
  return { ok: true, change: undone };
}
