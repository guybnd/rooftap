// How every API route starts and ends. A route file exports one handler per
// method, built by the function that says who may call it:
//
//   export const GET = sessionRoute({ modules: ["recipes"] }, async ({ user, admin }) => {
//     return { recipes: await recipesOf(admin, user.id) };
//   });
//
// - `sessionRoute`: a signed-in person (cookie on web, Bearer on the phone).
// - `memberRoute`: the same, plus their household's id.
// - `operatorRoute`, `ownerRoute`: the two admin gates (admin-auth.ts).
// - `cronRoute`: the scheduler's shared secret.
// - `signedRoute`: another shared secret or signature the route checks itself.
// - `publicRoute`: anyone. The route table says why.
// Areas with more to look up build their own on `guardedRoute`: assistantRoute
// (assistant/route.ts), shopperRoute (shopper/route-helpers.ts), bankRoute
// (up-bank.ts) and aiReadRoute (ai/read-route.ts).
//
// The builder signs the caller in, answers 404 when one of `modules` is off
// for their household, turns what the handler returns into JSON (a Response
// passes through), and catches what it throws: a thrown `refuse(...)` is the
// answer, `onError` may turn other errors into one, and the rest is answered
// 500. It reports every error answered 5xx, so a route never does. api-route-guards.test.ts fails a route that exports a
// handler of its own.

import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { reportError, type ModuleId } from "@homeup/core";
import { requireOwner, requireServerOperator } from "@/lib/admin-auth";
import { refuse } from "@/lib/api-answer";
import { requireCronAuth } from "@/lib/hosting/cron-auth";
import { requireModules } from "@/lib/server-modules";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export { errorText } from "@homeup/core";
export { refuse } from "@/lib/api-answer";

/** What a person reads when a route fails in a way nobody planned for: never the error itself. */
export const SERVER_ERROR = "Something went wrong on Rooftap's side. Try again.";

export type RouteParams = Record<string, string | string[] | undefined>;

/** What every handler gets, whoever calls. */
export interface RouteRequest<P extends RouteParams = RouteParams> {
  request: Request;
  /** When the request came in, before the caller was looked up (ms). */
  receivedAt: number;
  /** The [id] parts of the address. */
  params: P;
  query: URLSearchParams;
  /** The JSON body, `{}` when there is none or it can't be read. Its fields are whatever was sent: check them. */
  json: <T extends object = Record<string, unknown>>() => Promise<T>;
  /** The JSON body, null when there is none or it can't be read. */
  jsonOrNull: <T extends object = Record<string, unknown>>() => Promise<T | null>;
}

export interface SessionCaller {
  user: User;
  userId: string;
  /** The service-role client: it skips row-level security, so filter by the caller. */
  admin: SupabaseClient;
}

export interface MemberCaller extends SessionCaller {
  groupId: string;
  /** The caller owns the household. */
  isOwner: boolean;
}

export interface RouteOptions<P extends RouteParams = RouteParams> {
  /** Modules that must all be on for the caller's household, or 404. A function picks them from the request. */
  modules?: readonly ModuleId[] | ((req: RouteRequest<P>) => readonly ModuleId[] | Promise<readonly ModuleId[]>);
  /** Turns an error the handler threw into an answer. Undefined leaves it to the builder: a report and a 500. */
  onError?: (err: unknown) => Response | undefined;
  /** What the log gets of an error, when the whole of it holds more than a log should. */
  report?: (err: unknown) => unknown;
}

/** How a route answers and logs what its handler throws. */
export type RouteErrorOptions = Pick<RouteOptions, "onError" | "report">;

export interface MemberRouteOptions<P extends RouteParams = RouteParams> extends RouteOptions<P> {
  /** What someone in no household is told. */
  noHousehold?: { status: number; error: string };
}

// `then?: never`: a promise is an object too, so without it a handler could promise `undefined` and compile.
type RouteAnswer = Response | (object & { then?: never });
export type Handler<C, P extends RouteParams> = (caller: C & RouteRequest<P>) => Promise<RouteAnswer> | RouteAnswer;

/** The function a route file exports. Next.js always passes the context; a test of a route with no [id] can leave it out. */
export interface RouteHandler<P extends RouteParams = RouteParams> {
  (request: Request): Promise<Response>;
  (request: Request, context: { params: Promise<P> }): Promise<Response>;
}

/** Works out who is calling. A Response refuses them. */
type Guard<C, P extends RouteParams> = (req: RouteRequest<P>) => Promise<C | Response>;

function routeRequest<P extends RouteParams>(request: Request, params: P): RouteRequest<P> {
  // A body can be read once, so every reader shares the first read.
  let read: Promise<unknown> | undefined;
  const sent = () => (read ??= request.json().catch(() => null /* no body, or one that is not JSON: the reader answers 400 */));
  return {
    request,
    receivedAt: Date.now(),
    params,
    query: new URL(request.url).searchParams,
    json: async <T extends object>() => ((await sent()) ?? {}) as T,
    jsonOrNull: async <T extends object>() => (await sent()) as T | null,
  };
}

/** "/api/shopper/scout/[id]": the route in a report, with no ids. */
function routeName(req: RouteRequest): string {
  let path = new URL(req.request.url).pathname;
  for (const [key, value] of Object.entries(req.params)) {
    if (typeof value === "string" && value) path = path.replace(encodeURIComponent(value), `[${key}]`);
  }
  return path;
}

/** One object with both sides' fields. Getters stay getters, so `admin` is only made for a handler that uses it. */
function joined<A extends object, B extends object>(a: A, b: B): A & B {
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(a), ...Object.getOwnPropertyDescriptors(b) }) as A & B;
}

/** `admin`, made on first use: many routes never touch the database. */
function lazyAdmin(): { admin: SupabaseClient } {
  let admin: SupabaseClient | undefined;
  return {
    get admin() {
      return (admin ??= createAdminClient());
    },
  };
}

/** A route behind `guard`. Use one of the named builders; an area with its own lookup builds on this. */
export function guardedRoute<C extends object, P extends RouteParams = RouteParams>(
  guard: Guard<C, P>,
  options: RouteErrorOptions,
  handler: Handler<C, P>
): RouteHandler<P> {
  return async (request: Request, context?: { params: Promise<P> }) => {
    const req = routeRequest(request, ((await context?.params) ?? {}) as P);
    let signedIn = false;
    try {
      const caller = await guard(req);
      if (caller instanceof Response) return caller;
      signedIn = true;
      const answer = await handler(joined(caller, req));
      return answer instanceof Response ? answer : NextResponse.json(answer);
    } catch (err) {
      if (err instanceof Response) return err;
      // Next.js throws its own signals through handlers (redirect, notFound).
      unstable_rethrow(err);
      // The route's own words are for its own work, never for a failed sign-in check.
      const answer = signedIn ? options.onError?.(err) : undefined;
      // A 5xx is this server's own trouble, whatever words the route has for it.
      if (!answer || answer.status >= 500) reportError(`${request.method} ${routeName(req)} failed`, options.report ? options.report(err) : err);
      return answer ?? refuse(500, SERVER_ERROR);
    }
  };
}

/** The signed-in caller, or the refusal: 401 with no session, 404 when one of the route's modules is off. */
export async function sessionCaller<P extends RouteParams>(req: RouteRequest<P>, modules: RouteOptions<P>["modules"]): Promise<SessionCaller | Response> {
  const user = await getSessionUser();
  if (!user) return refuse(401, "Unauthorized");
  const needed = typeof modules === "function" ? await modules(req) : (modules ?? []);
  if (needed.length) {
    const off = await requireModules(user.id, ...needed);
    if (off) return off;
  }
  return joined({ user, userId: user.id }, lazyAdmin());
}

export function sessionRoute<P extends RouteParams = RouteParams>(options: RouteOptions<P>, handler: Handler<SessionCaller, P>): RouteHandler<P> {
  return guardedRoute<SessionCaller, P>((req) => sessionCaller(req, options.modules), options, handler);
}

/** The signed-in caller and their household. */
export async function memberCaller<P extends RouteParams>(req: RouteRequest<P>, options: MemberRouteOptions<P>): Promise<MemberCaller | Response> {
  const caller = await sessionCaller(req, options.modules);
  if (caller instanceof Response) return caller;
  const { data } = await caller.admin.from("group_members").select("group_id, role").eq("user_id", caller.userId).limit(1).maybeSingle();
  const { status, error } = options.noHousehold ?? { status: 404, error: "Not found" };
  return data ? { ...caller, groupId: data.group_id as string, isOwner: data.role === "owner" } : refuse(status, error);
}

export function memberRoute<P extends RouteParams = RouteParams>(options: MemberRouteOptions<P>, handler: Handler<MemberCaller, P>): RouteHandler<P> {
  return guardedRoute<MemberCaller, P>((req) => memberCaller(req, options), options, handler);
}

/** The people who run the server (SERVER_OPERATOR_EMAILS): server-wide settings. */
export function operatorRoute<P extends RouteParams = RouteParams>(
  options: RouteErrorOptions,
  handler: Handler<{ user: User; admin: SupabaseClient }, P>
): RouteHandler<P> {
  return guardedRoute<{ user: User; admin: SupabaseClient }, P>(
    async () => {
      const gate = await requireServerOperator();
      return "error" in gate ? gate.error : gate;
    },
    options,
    handler
  );
}

/**
 * An owner of the household the request names (`household`), or, with none
 * named, of the household they own. `household` answers the id, or a refusal
 * when the request should have named one.
 */
export function ownerRoute<P extends RouteParams = RouteParams>(
  options: RouteErrorOptions & { household?: (req: RouteRequest<P>) => Promise<string | Response> },
  handler: Handler<{ user: User; admin: SupabaseClient; groupId: string }, P>
): RouteHandler<P> {
  return guardedRoute<{ user: User; admin: SupabaseClient; groupId: string }, P>(
    async (req) => {
      const named = await options.household?.(req);
      if (named instanceof Response) return named;
      const gate = await (named ? requireOwner(named) : requireOwner());
      return "error" in gate ? gate.error : gate;
    },
    options,
    handler
  );
}

/** A scheduled job (`Authorization: Bearer $CRON_SECRET`). */
export function cronRoute(options: RouteErrorOptions, handler: Handler<{ admin: SupabaseClient }, RouteParams>): RouteHandler {
  return guardedRoute<{ admin: SupabaseClient }>(async ({ request }) => requireCronAuth(request) ?? lazyAdmin(), options, handler);
}

/**
 * A caller that proves itself with a secret or a signature of its own.
 * `check` answers what the handler needs from it, or the refusal.
 */
export function signedRoute<C extends object, P extends RouteParams = RouteParams>(
  options: RouteErrorOptions & { check: Guard<C, P> },
  handler: Handler<C, P>
): RouteHandler<P> {
  return guardedRoute<C, P>(options.check, options, handler);
}

/** Anyone may call it. */
export function publicRoute<P extends RouteParams = RouteParams>(options: RouteErrorOptions, handler: Handler<{ admin: SupabaseClient }, P>): RouteHandler<P> {
  return guardedRoute<{ admin: SupabaseClient }, P>(async () => lazyAdmin(), options, handler);
}
