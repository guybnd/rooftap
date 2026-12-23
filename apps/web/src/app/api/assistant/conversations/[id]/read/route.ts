import { assistantErrorResponse, findConversation } from "@/lib/assistant/service";
import { markConversationRead } from "@/lib/assistant/reads";
import { assistantRoute } from "@/lib/assistant/route";

// The app read a conversation's reply on screen, or (`seen`) told the person
// about it with a banner elsewhere in the app. Either way no push goes out
// for it; only a read clears the unread dot.
export const POST = assistantRoute<{ id: string }>({}, async (ctx) => {
  const { id } = ctx.params;
  const body = await ctx.json<{ seen?: unknown }>();
  const conversation = await findConversation(ctx, id);
  if (!conversation) return assistantErrorResponse(404, "Not found");
  await markConversationRead(ctx, id, { seen: body.seen === true });
  return { ok: true };
});
