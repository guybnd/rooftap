import { guardedRoute, type Handler, type RouteHandler, type RouteErrorOptions, type RouteParams } from "@/lib/api-route";
import { assistantContextFor, assistantErrorResponse, type AssistantContext } from "@/lib/assistant/service";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

type AssistantOptions = RouteErrorOptions & {
  /** Answers a household whose plan has no assistant too (its settings, its status). */
  allowNoAccess?: boolean;
};

async function assistantCaller({ allowNoAccess }: AssistantOptions): Promise<AssistantContext | Response> {
  const user = await getSessionUser();
  if (!user) return assistantErrorResponse(401, "Unauthorized");
  const ctx = await assistantContextFor(createAdminClient(), user.id);
  if ("error" in ctx) return assistantErrorResponse(ctx.status, ctx.error, ctx.code);
  if (ctx.access === "none" && !allowNoAccess) {
    return assistantErrorResponse(402, "The assistant comes with Plus.", "assistant_requires_plus");
  }
  return ctx;
}

/**
 * An /api/assistant route: a signed-in member, the assistant module on for
 * their household, and (unless `allowNoAccess`) a plan that includes it.
 */
export function assistantRoute<P extends RouteParams = RouteParams>(options: AssistantOptions, handler: Handler<AssistantContext, P>): RouteHandler<P> {
  return guardedRoute<AssistantContext, P>(() => assistantCaller(options), options, handler);
}
