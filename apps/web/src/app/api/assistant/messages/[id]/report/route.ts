import { assistantErrorResponse, reportReply } from "@/lib/assistant/service";
import { assistantRoute } from "@/lib/assistant/route";

// A member reports an Assistant reply (Google Play's rule for AI answers).
// It works without Plus too: a chat that is now read-only can still be reported.
export const POST = assistantRoute<{ id: string }>({ allowNoAccess: true }, async (ctx) => {
  const { id } = ctx.params;
  const body = await ctx.json<{ reason?: unknown }>();
  if (body.reason !== undefined && typeof body.reason !== "string") return assistantErrorResponse(400, "reason must be text");
  const out = await reportReply(ctx, id, (body.reason as string | undefined) ?? "");
  if (!out.ok) return assistantErrorResponse(out.status, out.error);
  return { ok: true };
});
