import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MODULES } from "@homeup/core";

// Every API route says who may call it and which module it belongs to.
// Each route.ts under app/api must be listed below, so a new route can't
// ship without someone deciding both, and the checks below make sure every
// method the route exports is built that way (lib/api-route.ts):
// - `auth`: the kind of builder. A session route reads the signed-in person
//   (cookie on web, Bearer on the phone); `operator` and `owner` are the admin
//   gates; `pat` is a bot key; `cron` and `signed` check a shared secret;
//   `public` routes say why they need no sign-in.
// - `module`: the module that must be on for the household, or null for a
//   platform route (which then says why). The route answers 404 when its
//   module is off: its builder's `modules`, or an area builder's own check.
// A handler written by hand (`export async function GET`) fails.

type Auth = "session" | "operator" | "owner" | "pat" | "cron" | "signed" | "public";
interface RouteRule {
  auth: Auth;
  module: string | null;
  /** Why a platform or public route has no module or no sign-in. */
  why?: string;
}

const ROUTES: Record<string, RouteRule> = {
  "admin/ai-providers": { auth: "operator", module: null, why: "server settings" },
  "admin/feedback": { auth: "operator", module: null, why: "server settings" },
  "admin/keys": { auth: "operator", module: null, why: "server settings" },
  "admin/keys/test": { auth: "operator", module: null, why: "server settings" },
  "admin/parsing-provider": { auth: "operator", module: null, why: "server settings" },
  "admin/users": { auth: "owner", module: null, why: "household members" },
  "bins/home-assistant": { auth: "session", module: "bins" },
  "ai-keys": { auth: "session", module: null, why: "the household's AI keys serve several modules" },

  "assistant/chat": { auth: "session", module: "assistant" },
  "assistant/conversations": { auth: "session", module: "assistant" },
  "assistant/conversations/[id]": { auth: "session", module: "assistant" },
  "assistant/conversations/[id]/read": { auth: "session", module: "assistant" },
  "assistant/home-assistant": { auth: "session", module: "assistant" },
  "assistant/limits": { auth: "session", module: "assistant" },
  "assistant/memories": { auth: "session", module: "assistant" },
  "assistant/memories/[id]": { auth: "session", module: "assistant" },
  "assistant/notify-prefs": { auth: "session", module: "assistant" },
  "assistant/photos": { auth: "session", module: "assistant" },
  "assistant/messages/[id]/report": { auth: "session", module: "assistant" },
  "assistant/messages/[id]/undo": { auth: "session", module: "assistant" },
  "assistant/proposals/[id]": { auth: "session", module: "assistant" },
  "assistant/settings": { auth: "session", module: "assistant" },
  "assistant/status": { auth: "session", module: "assistant" },
  "assistant/telegram": { auth: "session", module: "assistant" },
  "assistant/telegram/webhook": { auth: "signed", module: null, why: "Telegram's secret header; the linked person's household is checked per message" },
  "assistant/usage": { auth: "session", module: "assistant" },

  "account/delete": { auth: "session", module: null, why: "deleting your own account" },
  "auth/bypass": { auth: "public", module: null, why: "test login, 404 in production unless ALLOW_AUTH_BYPASS" },
  "uploads/cleanup": { auth: "cron", module: null, why: "removes unfinished uploads of every household" },
  "demo/reset": { auth: "cron", module: null, why: "resets the demo household, 404 unless the server has a demo account" },
  "demo/stress-reset": { auth: "cron", module: null, why: "resets the stress test household (heavy data for speed runs), 404 unless the server has a demo account" },

  "calendar/calendars": { auth: "session", module: "google-calendar" },
  "calendar/connection": { auth: "session", module: "google-calendar" },
  "calendar/dismiss": { auth: "session", module: "google-calendar" },
  "calendar/events": { auth: "session", module: "google-calendar" },
  "calendar/import": { auth: "session", module: "google-calendar" },
  "calendar/share": { auth: "session", module: "google-calendar" },
  "calendar/status": { auth: "session", module: "google-calendar" },
  "calendar/suggestions": { auth: "session", module: "google-calendar" },
  "calendar/unshare": { auth: "session", module: "google-calendar" },

  directions: { auth: "session", module: null, why: "a map lookup that Home Search and the calendar both use" },
  "event-forecast": { auth: "session", module: null, why: "weather lookup only, no household data" },
  "event-travel": { auth: "session", module: null, why: "a travel-time lookup only, no household data" },
  "geocode-backfill": { auth: "session", module: "search" },
  "feedback/crash": { auth: "session", module: null, why: "crash reports from the error screen, for every module" },
  "feedback/crash/upstream": {
    auth: "public",
    module: null,
    why: "self-hosted servers have no account here; hosted only, scrubbed, capped per day",
  },
  geocode: { auth: "session", module: null, why: "address lookup for several modules" },
  "home-place": { auth: "session", module: null, why: "the welcome flow finds the household address" },
  mcp: { auth: "pat", module: null, why: "the mcp module is checked inside, per tool and for the whole endpoint" },
  "money/summaries": { auth: "cron", module: null, why: "the daily job checks each household's modules" },
  "nearby-pois": { auth: "session", module: null, why: "a map lookup that Home Search and Home both use" },
  "oauth/authorize": { auth: "session", module: null, why: "MCP sign-in" },
  "oauth/connections": { auth: "session", module: null, why: "MCP sign-in" },
  "oauth/register": { auth: "public", module: null, why: "OAuth client registration, which the spec makes public" },
  "oauth/token": { auth: "public", module: null, why: "the OAuth token exchange checks the code or refresh token itself" },

  "parse-event": { auth: "session", module: "calendar" },
  "parse-bins": { auth: "session", module: "bins" },
  "parse-listing": { auth: "session", module: "search" },
  "documents/read": { auth: "session", module: "documents" },
  "documents/tidy": { auth: "session", module: "documents" },
  "parse-receipt": { auth: "session", module: "groceries" },
  "invite/account": {
    auth: "public",
    module: null,
    why: "makes an account for a person who opened a household invite link; the link is the permission, capped per link",
  },
  "meal-plan/draft": { auth: "session", module: "meals" },
  "parse-recipe": { auth: "session", module: "recipes" },
  "recipe-nutrition": { auth: "session", module: "recipes" },
  "recipe-photo": { auth: "session", module: "recipes" },

  "notify/morning-summary": { auth: "signed", module: null, why: "only the notify-morning-summary function calls it, with the notify secret; the assistant module is checked for the person it names" },
  pat: { auth: "session", module: null, why: "the person's bot key" },
  "poi-backfill": { auth: "session", module: "search" },
  "public-config": { auth: "public", module: null, why: "what a sign-in screen needs before anyone signs in" },
  "push/device-token": { auth: "session", module: null, why: "notifications for every module" },
  "push/subscribe": { auth: "session", module: null, why: "notifications for every module" },
  "server-update": { auth: "session", module: null, why: "server upgrades, told only to the people who run the server" },
  "server-update/install": { auth: "session", module: null, why: "server upgrades, started only by the people who run the server" },
  "setup/first-user": { auth: "public", module: null, why: "the first account on a new server, closed once any account exists" },
  "setup/status": { auth: "public", module: null, why: "only says whether any account exists" },

  "shopper/deals": { auth: "session", module: "shopper" },
  "shopper/lookup": { auth: "session", module: "shopper" },
  "shopper/offers": { auth: "session", module: "shopper" },
  "shopper/refresh": { auth: "cron", module: null, why: "the price job checks each household's modules" },
  "shopper/scout": { auth: "session", module: "shopper" },
  "shopper/scout/[id]": { auth: "session", module: "shopper" },
  "shopper/scout/[id]/messages": { auth: "session", module: "shopper" },
  "shopper/scout/picks/[id]": { auth: "session", module: "shopper" },
  "shopper/sources": { auth: "session", module: "shopper" },

  storage: { auth: "session", module: null, why: "file uploads for Documents, photos and receipts" },
  "storage/preview": { auth: "session", module: null, why: "a picture of a file's first page, for any file the gate opens" },

  "bank-import": { auth: "session", module: null, why: "bank statement import is a connector in Settings, not a module" },
  "up-bank": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/digest": { auth: "cron", module: null, why: "the weekly job checks each household" },
  "up-bank/links/[costItemId]": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/links/[costItemId]/merge": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/overview": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/payees": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/spending": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/transactions": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/transactions/[id]": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/shops": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/transactions/[id]/cost": { auth: "session", module: null, why: "Up Bank is a connector in Settings, not a module" },
  "up-bank/webhook/[hookId]": { auth: "signed", module: null, why: "Up's HMAC signature with the connection's secret" },

  weather: { auth: "session", module: null, why: "Home's weather" },
};

// Which builders sign a caller in which way.
const BUILDERS: Record<string, Auth> = {
  sessionRoute: "session",
  memberRoute: "session",
  aiReadRoute: "session",
  assistantRoute: "session",
  bankRoute: "session",
  shopperRoute: "session",
  wantRoute: "session",
  operatorRoute: "operator",
  ownerRoute: "owner",
  cronRoute: "cron",
  signedRoute: "signed",
  publicRoute: "public",
};

// What a signed route's `check` must call.
const SIGNATURE_CHECK = /\b(sameSecret|upSignatureValid)\(/;

// Area builders that check their one module for every route.
const BUILDER_MODULE: Record<string, string> = { assistantRoute: "assistant", shopperRoute: "shopper", wantRoute: "shopper" };

// Routes that still sign their caller in by hand. The sign-in for other apps
// answers in the shapes OAuth and MCP set, not `{ error }`. Only shrinks.
const BY_HAND: Record<string, RegExp> = {
  mcp: /\bresolvePatUser\(/,
  "oauth/authorize": /\bgetSessionUser\(/,
  "oauth/connections": /\bgetSessionUser\(/,
  "oauth/register": /./,
  "oauth/token": /./,
  pat: /\bgetSessionUser\(/,
};

const API_DIR = join(fileURLToPath(new URL(".", import.meta.url)), "..", "app", "api");

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === "route.ts" ? [full] : [];
  });
}

const found = new Map(
  routeFiles(API_DIR).map((file) => [relative(API_DIR, file).split(sep).slice(0, -1).join("/"), readFileSync(file, "utf8")])
);

const METHODS = "GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD";

// Where a builder may come from: a function of the same name in the route itself is not one.
const BUILDER_FILES = ["@/lib/api-route", "@/lib/ai/read-route", "@/lib/assistant/route", "@/lib/shopper/route-helpers", "@/lib/up-bank"];

function importsBuilder(src: string, name: string): boolean {
  return [...src.matchAll(/^import \{([^}]*)\} from "([^"]+)";/gm)].some(([, names, from]) => BUILDER_FILES.includes(from) && names.split(",").some((n) => n.trim() === name));
}

/** Each method a route exports, with the builder that made it (null: written by hand) and that builder's options. */
function handlers(src: string): { method: string; builder: string | null; options: string }[] {
  const out: { method: string; builder: string | null; options: string }[] = [];
  // `export const GET = sessionRoute(...), POST = open;` hides the second one.
  const second = new RegExp(`\\),\\s*(?:${METHODS}) = `).test(src);
  // Every export counts: one this reads as neither a built method nor route config or a type is by hand.
  for (const m of src.matchAll(/^[ \t]*export\b(.*)$/gm)) {
    if (/^ (?:type|interface) |^ const (?:maxDuration|runtime|dynamic|revalidate) = [\w"-]+;$/.test(m[1])) continue;
    const built = new RegExp(`^ const (${METHODS}) = (\\w+)(?:<.*?>)?\\((.*)$`).exec(m[1]);
    const known = built && !second && built[2] in BUILDERS && importsBuilder(src, built[2]);
    const method = built?.[1] ?? new RegExp(`\\b(${METHODS})\\b`).exec(m[1])?.[1] ?? "?";
    out.push({ method, builder: known ? built[2] : null, options: known ? built[3] : "" });
  }
  return out;
}

function gatesModule(src: string, module: string): boolean {
  const all = handlers(src);
  const named = (text: string) => text.includes(`"${module}"`);
  return (
    all.length > 0 &&
    all.every(({ builder, options }) => {
      if (builder && BUILDER_MODULE[builder] === module) return true;
      const list = /\bmodules: (\[[^\]]*\]|\w+)/.exec(options)?.[1];
      if (!list) return false;
      // `modules: receiptModule`: a function in the same file picks them from the request.
      return list.startsWith("[") ? named(list) : named(new RegExp(`function ${list}\\b[\\s\\S]*?\\n\\}`).exec(src)?.[0] ?? "");
    })
  );
}

describe("API route guards", () => {
  it("lists every route, and no route that is gone", () => {
    expect([...found.keys()].sort()).toEqual(Object.keys(ROUTES).sort());
  });

  it("names real modules, and says why a route has no module or no sign-in", () => {
    const ids = new Set(MODULES.map((m) => m.id));
    for (const [route, rule] of Object.entries(ROUTES)) {
      if (rule.module) expect(ids.has(rule.module as never), `${route}: unknown module ${rule.module}`).toBe(true);
      if (!rule.module || rule.auth === "public") expect(rule.why, `${route} needs a why`).toBeTruthy();
    }
  });

  it.each(Object.entries(ROUTES).filter(([route]) => !BY_HAND[route]))("%s is built for its callers", (route, rule) => {
    const all = handlers(found.get(route) ?? "");
    expect(all.length, `${route} exports no method`).toBeGreaterThan(0);
    for (const { method, builder } of all) {
      expect(builder, `${route} ${method}: build it with one of lib/api-route.ts's builders`).not.toBeNull();
      expect(BUILDERS[builder!], `${route} ${method} is built with ${builder}`).toBe(rule.auth);
    }
    if (rule.auth === "signed") expect(found.get(route), `${route} must check the signature or secret`).toMatch(SIGNATURE_CHECK);
  });

  it.each(Object.entries(BY_HAND))("%s signs its caller in by hand", (route, guard) => {
    const src = found.get(route) ?? "";
    expect(guard.test(src)).toBe(true);
    expect(handlers(src).some((h) => !h.builder), `${route} is on a builder now: delete its BY_HAND line`).toBe(true);
  });

  it.each(Object.entries(ROUTES).filter(([, r]) => r.module))("%s answers 404 when its module is off", (route, rule) => {
    expect(gatesModule(found.get(route) ?? "", rule.module!)).toBe(true);
  });

  it("each check is real: it fails without its gate", () => {
    const recipe = found.get("parse-recipe") ?? "";
    expect(gatesModule(recipe, "recipes")).toBe(true);
    expect(gatesModule(recipe.replace(/modules: \[[^\]]*\]/, ""), "recipes")).toBe(false);
    expect(gatesModule(recipe, "groceries")).toBe(false);
    expect(gatesModule(found.get("parse-receipt") ?? "", "groceries")).toBe(true);
    // One method with the gate doesn't cover another without it.
    expect(gatesModule(`${recipe}\nexport const GET = sessionRoute({}, async () => ({}));`, "recipes")).toBe(false);
    const imported = 'import { sessionRoute } from "@/lib/api-route";\n';
    expect(handlers(`${imported}export const GET = sessionRoute({}, h);`)).toMatchObject([{ method: "GET", builder: "sessionRoute" }]);
    for (const line of [
      "export async function GET() {",
      "  export async function GET() {",
      "export const GET = withAuth(async () => {",
      "export { handler as GET };",
      "export const { GET } = open;",
      "export var GET = open;",
      "const sessionRoute = (_o, h) => h;\nexport const GET = sessionRoute({}, h);",
    ]) {
      expect(handlers(line), line).toEqual([{ method: "GET", builder: null, options: "" }]);
    }
    expect(handlers('export * from "./open";')).toMatchObject([{ builder: null }]);
    expect(handlers(`${imported}export const PUT = sessionRoute({}, h), POST = open;`)).toMatchObject([{ builder: null }]);
    expect(handlers(`${imported}export const PUT = sessionRoute({}, async () => {\n  return {};\n}), POST = open;`)).toMatchObject([{ builder: null }]);
  });

  // The phone sends a Bearer token and has no cookie. A route that checks only
  // the cookie answers every phone 401, as parse-listing did until HOUP-1063.
  it("only web-only routes check the cookie alone", () => {
    const COOKIE_ONLY = ["auth/bypass"];
    const cookieOnly = [...found].filter(([, src]) => src.includes("@/lib/supabase/server") && !handlers(src).some((h) => h.builder && BUILDERS[h.builder] === "session") && !src.includes("getSessionUser")).map(([route]) => route);
    expect(cookieOnly.sort(), "use sessionRoute (lib/api-route.ts), which takes the phone's token too").toEqual(COOKIE_ONLY);
  });
});
