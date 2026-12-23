import { reportError } from "@homeup/core";
import { after } from "next/server";
import {
  MAX_ASSISTANT_PHOTOS,
  SSE_PING,
  encodeSseEvent,
  isAssistantPhotoPathFor,
  cleanHere,
  cleanScreenPath,
  parseCookAskContext,
  type AssistantStreamEvent,
  type ConversationKind,
} from "@homeup/core";
import { assistantErrorResponse, runChat, type AssistantContext, type ChatOutcome } from "@/lib/assistant/service";
import { notifyHousehold, notifyIfAway } from "@/lib/assistant/reads";
import { SERVER_ERROR } from "@/lib/api-route";
import { assistantRoute } from "@/lib/assistant/route";

// HOUP-443: one assistant turn. Starts a quick ask or chat, continues one,
// or talks in the household thread, and answers with the stored messages.
// HOUP-509: a request that accepts `text/event-stream` gets the turn as it
// happens (core's AssistantStreamEvent), ending with the same body.
export const maxDuration = 60;

const KINDS = new Set<ConversationKind>(["quick", "chat", "household"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A quiet stream (a slow tool) still sends something this often, so proxies keep it open. */
const PING_MS = 10_000;

/** Pushes and bookkeeping once the reply is out. */
async function afterTurn(ctx: AssistantContext, out: Extract<ChatOutcome, { ok: true }>) {
  if (out.replayed) return;
  // If the person left while Rooftap was thinking, the reply reaches them as a push.
  const reply = out.messages.findLast((m) => m.role === "assistant");
  const conversation = out.conversation;
  const posted = out.posted;
  await Promise.all([
    reply ? notifyIfAway(ctx, conversation, reply).catch((e) => reportError("[assistant] reply push failed", e)) : null,
    // A member's message in the household thread reaches the other members.
    posted ? notifyHousehold(ctx, conversation, posted).catch((e) => reportError("[assistant] household push failed", e)) : null,
    out.afterReply(),
  ]);
}

export const POST = assistantRoute({}, async (ctx) => {
  const body = await ctx.json<{ text?: unknown; conversationId?: unknown; kind?: unknown; reopen?: unknown; lastWaitMs?: unknown; cook?: unknown; screen?: unknown; here?: unknown; photos?: unknown; helper?: unknown; messageId?: unknown }>();
  const sentPhotos = Array.isArray(body.photos) ? body.photos : [];
  if (typeof body.text !== "string" || (!body.text.trim() && sentPhotos.length === 0)) return assistantErrorResponse(400, "text is required");
  if (body.text.length > 4000) return assistantErrorResponse(400, "That message is too long.");
  if (sentPhotos.length > MAX_ASSISTANT_PHOTOS) return assistantErrorResponse(400, `Up to ${MAX_ASSISTANT_PHOTOS} photos at a time.`);
  // Only photos this person uploaded for this household (from /api/assistant/photos).
  if (!sentPhotos.every((p) => isAssistantPhotoPathFor(p, ctx.groupId, ctx.userId))) return assistantErrorResponse(400, "That photo can't be sent.");
  const kind = typeof body.kind === "string" && KINDS.has(body.kind as ConversationKind) ? (body.kind as ConversationKind) : "quick";
  const input = {
    text: body.text,
    conversationId: typeof body.conversationId === "string" ? body.conversationId : null,
    kind,
    reopen: body.reopen === true,
    receivedAt: ctx.receivedAt,
    lastWaitMs: typeof body.lastWaitMs === "number" && Number.isFinite(body.lastWaitMs) ? Math.round(body.lastWaitMs) : undefined,
    // Asked from cook mode (Recipes v2 R7): the recipe and step on screen.
    cook: parseCookAskContext(body.cook),
    // Asked from the pop-up chat: the route of the screen behind it.
    screen: cleanScreenPath(body.screen),
    // Where the device is, sent only with a "near me" ask; never stored.
    here: cleanHere(body.here),
    // A module helper's chat (core module-helpers.ts); runChat checks the helper exists and is on.
    helper: typeof body.helper === "string" ? body.helper.slice(0, 64) : null,
    photos: [...new Set(sentPhotos as string[])],
    // The app's id for the message, the same when it sends it again after an error.
    messageId: typeof body.messageId === "string" && UUID.test(body.messageId) ? body.messageId.toLowerCase() : null,
  };

  if (!ctx.request.headers.get("accept")?.includes("text/event-stream")) {
    const out = await runChat(ctx, input);
    if (!out.ok) return assistantErrorResponse(out.status, out.error, out.code);
    after(() => afterTurn(ctx, out));
    return { conversation: out.conversation, messages: out.messages, budget: out.budget };
  }

  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  // The person may close the app mid-reply; the turn carries on (and its push goes out), the writes just stop.
  const write = (chunk: string) => void writer.write(encoder.encode(chunk)).catch(() => {});
  const send = (event: AssistantStreamEvent) => write(encodeSseEvent(event));
  const ping = setInterval(() => write(SSE_PING), PING_MS);
  const turn = runChat(ctx, { ...input, onStream: send })
    .then((out) => {
      if (out.ok) send({ type: "done", response: { conversation: out.conversation, messages: out.messages, budget: out.budget } });
      else send({ type: "error", status: out.status, error: out.error, code: out.code ?? null });
      return out;
    })
    .catch((e) => {
      reportError("[assistant] streamed turn failed", e);
      send({ type: "error", status: 500, error: SERVER_ERROR });
      return null;
    })
    .finally(() => {
      clearInterval(ping);
      void writer.close().catch(() => {});
    });
  // Registered now, while the request is in scope; it runs once the stream has closed.
  after(async () => {
    const out = await turn;
    if (out?.ok) await afterTurn(ctx, out);
  });
  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      // nginx-style proxies (and some self-host setups) buffer responses unless told not to.
      "X-Accel-Buffering": "no",
    },
  });
});
