import { assistantErrorResponse } from "@/lib/assistant/service";
import { loadNotifyPrefs, saveNotifyPrefs } from "@/lib/assistant/reads";
import { assistantRoute } from "@/lib/assistant/route";

// One person's "it answered" pushes: on or off, and whether they show the text.
export const GET = assistantRoute({ allowNoAccess: true }, async (ctx) => {
  return { prefs: await loadNotifyPrefs(ctx.admin, ctx.userId) };
});

export const PUT = assistantRoute({ allowNoAccess: true }, async (ctx) => {
  const body = await ctx.json<{ replies?: unknown; preview?: unknown }>();
  const patch: { replies?: boolean; preview?: boolean } = {};
  if (typeof body.replies === "boolean") patch.replies = body.replies;
  if (typeof body.preview === "boolean") patch.preview = body.preview;
  try {
    return { prefs: await saveNotifyPrefs(ctx.admin, ctx.userId, patch) };
  } catch (err) {
    return assistantErrorResponse(500, err instanceof Error ? err.message : "Could not save that.");
  }
});
