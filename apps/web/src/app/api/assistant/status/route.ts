import { usageMonth } from "@homeup/core";
import { assistantBrain, listConversations, loadSettings, monthUsage } from "@/lib/assistant/service";
import { brainTakesPhotos } from "@/lib/assistant/provider";
import { assistantRoute } from "@/lib/assistant/route";

// HOUP-443: what the Home space and the Plus sheet need to know: whether this
// household may use the assistant, whether a model is set up, what is
// waiting on this person, and this month's spend.
export const GET = assistantRoute({ allowNoAccess: true }, async (ctx) => {
  if (ctx.access === "none") {
    return { access: "none", ready: false, pending: 0, spentCents: 0, isOwner: ctx.isOwner };
  }
  const [brain, conversations, usage] = await Promise.all([assistantBrain(ctx.admin, ctx.groupId, loadSettings(ctx.admin, ctx.groupId).then((s) => ({ chat: s.chatModel, quick: s.quickModel }))), listConversations(ctx), monthUsage(ctx.admin, ctx.groupId, usageMonth())]);
  const micros = usage.reduce((t, r) => t + Number(r.cost_micros ?? 0), 0);
  return {
    access: ctx.access,
    ready: !!brain,
    pending: conversations.reduce((t, c) => t + c.pending, 0),
    spentCents: Math.ceil(micros / 10_000),
    isOwner: ctx.isOwner,
    unread: conversations.filter((c) => c.unread).length,
    // A turn with photos moves to whichever of the household's models can see them.
    photos: !!brain && (brainTakesPhotos(brain, brain.chatModel) || brainTakesPhotos(brain.quickBrain ?? brain, (brain.quickBrain ?? brain).quickModel)),
  };
});
