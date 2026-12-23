import { assistantErrorResponse } from "@/lib/assistant/service";
import { undoChange } from "@/lib/assistant/undo-change";
import { assistantRoute } from "@/lib/assistant/route";

// HOUP-1056: takes back one change a reply made (Undo on the Filed card).
// It works without Plus too: taking back a change never asks the model.
export const POST = assistantRoute<{ id: string }>({ allowNoAccess: true }, async (ctx) => {
  const { id } = ctx.params;
  const body = await ctx.json<{ index?: unknown }>();
  if (typeof body.index !== "number" || !Number.isInteger(body.index) || body.index < 0 || body.index > 400) {
    return assistantErrorResponse(400, "index is required");
  }
  const out = await undoChange(ctx, id, body.index);
  if (!out.ok) return assistantErrorResponse(out.status, out.error);
  return { change: out.change };
});
