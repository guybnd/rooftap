import { archivedCount, listConversations } from "@/lib/assistant/service";
import { assistantRoute } from "@/lib/assistant/route";

// HOUP-443: this person's quick asks and chats, plus the household thread.
// `?archived=1` lists only the chats they archived; the plain list says how
// many there are, for the "Archived" link.
export const GET = assistantRoute({}, async (ctx) => {
  if (ctx.query.get("archived") === "1") {
    return { conversations: await listConversations(ctx, { archived: true }) };
  }
  const [conversations, archived] = await Promise.all([listConversations(ctx), archivedCount(ctx)]);
  return { conversations, archived };
});
