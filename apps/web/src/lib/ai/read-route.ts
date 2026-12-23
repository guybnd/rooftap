import { aiBlockedResponse, AiBlockedError, recordAiRead, resolveAiKey, type ResolvedAiKey } from "@/lib/ai/access";
import { errorText, guardedRoute, refuse, sessionCaller, type Handler, type RouteHandler, type RouteOptions, type RouteParams, type SessionCaller } from "@/lib/api-route";

export interface AiReadCaller extends SessionCaller {
  /** Runs one AI read with the household's key, or the server's, and counts it once it worked. */
  read: <T>(work: (key: ResolvedAiKey) => Promise<T>) => Promise<T>;
}

/** "Parse failed: ..." for a read that didn't work: 500 when the server has no key for it, 502 when the model failed. */
function readFailed(err: unknown): Response {
  const message = errorText(err, "Parse failed");
  return refuse(message.includes("is not configured") ? 500 : 502, `Parse failed: ${message}`);
}

/** What the log gets: the AI client's whole error also holds its request and headers. */
function readFailure(err: unknown) {
  return { message: errorText(err, String(err)), status: (err as { status?: number })?.status, name: (err as Error)?.name };
}

/**
 * A route that has a model read something (a receipt, a recipe, a ticket): a
 * signed-in person, their modules on, and an AI key they may use for this
 * `kind` of read, or the answer the apps turn into "add a key" (402, 503).
 */
export function aiReadRoute(kind: Parameters<typeof resolveAiKey>[1], options: RouteOptions, handler: Handler<AiReadCaller, RouteParams>): RouteHandler {
  return guardedRoute<AiReadCaller>(
    async (req) => {
      const caller = await sessionCaller(req, options.modules);
      if (caller instanceof Response) return caller;
      try {
        const key = await resolveAiKey(caller.userId, kind);
        return {
          ...caller,
          read: async (work) => {
            const result = await work(key);
            await recordAiRead(key);
            return result;
          },
        };
      } catch (err) {
        if (err instanceof AiBlockedError) return aiBlockedResponse(err);
        throw err;
      }
    },
    { onError: options.onError ?? readFailed, report: readFailure },
    handler
  );
}
