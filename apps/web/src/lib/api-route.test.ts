import { beforeEach, describe, expect, it, vi } from "vitest";

// What every API route gets from its builder: who may call, whose household,
// one answer for a mistake. api-route-guards.test.ts makes sure they all use one.

const getSessionUser = vi.hoisted(() => vi.fn());
const requireModules = vi.hoisted(() => vi.fn());
const createAdminClient = vi.hoisted(() => vi.fn());
const reportError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/session", () => ({ getSessionUser }));
vi.mock("@/lib/server-modules", () => ({ requireModules }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@homeup/core", async (orig) => ({ ...(await orig<typeof import("@homeup/core")>()), reportError }));

import { redirect } from "next/navigation";
import { cronRoute, errorText, memberRoute, operatorRoute, ownerRoute, publicRoute, refuse, SERVER_ERROR, sessionRoute, signedRoute } from "./api-route";

const url = "https://test.invalid/api/things/abc?month=2026-12";
const post = (body?: string) => new Request(url, { method: "POST", body: body ?? "{}" });

function adminWith(member: { group_id: string; role: string } | null) {
  const chain = { select: () => chain, eq: () => chain, limit: () => chain, maybeSingle: async () => ({ data: member }) };
  return { from: () => chain };
}

beforeEach(() => {
  vi.clearAllMocks();
  getSessionUser.mockResolvedValue({ id: "u1", email: "sam@example.com" });
  requireModules.mockResolvedValue(null);
  createAdminClient.mockReturnValue(adminWith({ group_id: "g1", role: "member" }));
});

describe("sessionRoute", () => {
  it("answers 401 and never runs the handler with nobody signed in", async () => {
    getSessionUser.mockResolvedValue(null);
    const handler = vi.fn();
    const res = await sessionRoute({ modules: ["recipes"] }, handler)(post());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expect(handler).not.toHaveBeenCalled();
    expect(requireModules).not.toHaveBeenCalled();
  });

  it("answers with the module check's 404 when a module is off", async () => {
    requireModules.mockResolvedValue(refuse(404, "Not found"));
    const handler = vi.fn();
    const res = await sessionRoute({ modules: ["recipes", "meals"] }, handler)(post());
    expect(res.status).toBe(404);
    expect(requireModules).toHaveBeenCalledWith("u1", "recipes", "meals");
    expect(handler).not.toHaveBeenCalled();
  });

  it("can pick the module from the request, and the handler still reads the body", async () => {
    const route = sessionRoute({ modules: async ({ json }) => [(await json()).saved ? "documents" : "groceries"] }, async ({ json }) => await json());
    const res = await route(post(JSON.stringify({ saved: true })));
    expect(requireModules).toHaveBeenCalledWith("u1", "documents");
    expect(await res.json()).toEqual({ saved: true });
  });

  it("gives the handler its caller, params and query, and turns its answer into JSON", async () => {
    const route = sessionRoute<{ id: string }>({}, ({ userId, params, query }) => ({ userId, id: params.id, month: query.get("month") }));
    const res = await route(post(), { params: Promise.resolve({ id: "abc" }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "u1", id: "abc", month: "2026-12" });
  });

  it("passes a Response through", async () => {
    const res = await sessionRoute({}, () => new Response("hi", { status: 202 }))(post());
    expect(res.status).toBe(202);
    expect(await res.text()).toBe("hi");
  });

  it("makes the admin client only for a handler that uses it, once", async () => {
    await sessionRoute({}, () => ({}))(post());
    expect(createAdminClient).not.toHaveBeenCalled();
    await sessionRoute({}, (req) => ({ same: req.admin === req.admin }))(post());
    expect(createAdminClient).toHaveBeenCalledTimes(1);
  });
});

describe("the body", () => {
  it.each(["", "not json", "null"])("reads %j as nothing", async (sent) => {
    const res = await sessionRoute({}, async ({ json, jsonOrNull }) => ({ json: await json(), orNull: await jsonOrNull() }))(post(sent));
    expect(await res.json()).toEqual({ json: {}, orNull: null });
  });
});

describe("an error in a handler", () => {
  it("is reported by the route's address, with no id in it, and answered 500", async () => {
    const boom = new Error("column secret_x does not exist");
    const res = await sessionRoute<{ id: string }>({}, () => {
      throw boom;
    })(post(), { params: Promise.resolve({ id: "abc" }) });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: SERVER_ERROR });
    expect(reportError).toHaveBeenCalledWith("POST /api/things/[id] failed", boom);
  });

  it("answers with the route's own words, but not for a failed sign-in check", async () => {
    const route = sessionRoute({ onError: (err) => refuse(502, errorText(err, "No luck")) }, () => {
      throw new Error("The shop is down");
    });
    const res = await route(post());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "The shop is down" });
    // The route has words for it, and it is still this server's trouble.
    expect(reportError).toHaveBeenCalledTimes(1);
    getSessionUser.mockRejectedValue(new Error("auth is down"));
    expect(await (await route(post())).json()).toEqual({ error: SERVER_ERROR });
  });

  it("logs only what the route says may be logged", async () => {
    await sessionRoute({ report: (err) => errorText(err, "") }, () => {
      throw Object.assign(new Error("model down"), { headers: { authorization: "Bearer key" } });
    })(post());
    expect(reportError).toHaveBeenCalledWith("POST /api/things/abc failed", "model down");
  });

  it("does not report an answer that blames the request", async () => {
    await sessionRoute({ onError: () => refuse(422, "No") }, () => {
      throw new Error("x");
    })(post());
    expect(reportError).not.toHaveBeenCalled();
  });

  it("is the answer when it is a thrown refusal", async () => {
    const res = await sessionRoute({}, () => {
      throw refuse(409, "Taken", { code: "taken" });
    })(post());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Taken", code: "taken" });
    expect(reportError).not.toHaveBeenCalled();
  });

  it("lets Next.js's own signals through", async () => {
    await expect(sessionRoute({}, () => redirect("/home"))(post())).rejects.toThrow("NEXT_REDIRECT");
  });
});

describe("memberRoute", () => {
  it("adds the household and whether the caller owns it", async () => {
    createAdminClient.mockReturnValue(adminWith({ group_id: "g1", role: "owner" }));
    const res = await memberRoute({}, ({ groupId, isOwner }) => ({ groupId, isOwner }))(post());
    expect(await res.json()).toEqual({ groupId: "g1", isOwner: true });
  });

  it("refuses someone in no household, in the route's words", async () => {
    createAdminClient.mockReturnValue(adminWith(null));
    expect((await memberRoute({}, () => ({}))(post())).status).toBe(404);
    const res = await memberRoute({ noHousehold: { status: 400, error: "No group" } }, () => ({}))(post());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "No group" });
  });
});

describe("the other callers", () => {
  it("operatorRoute refuses someone the server does not name", async () => {
    vi.stubEnv("SERVER_OPERATOR_EMAILS", "boss@example.com");
    expect((await operatorRoute({}, () => ({}))(post())).status).toBe(403);
    vi.stubEnv("SERVER_OPERATOR_EMAILS", "sam@example.com");
    expect((await operatorRoute({}, () => ({}))(post())).status).toBe(200);
    vi.unstubAllEnvs();
  });

  it("ownerRoute refuses a member, and a request that names no household", async () => {
    expect((await ownerRoute({}, () => ({}))(post())).status).toBe(403);
    const named = ownerRoute({ household: async () => refuse(400, "Missing groupId") }, () => ({}));
    expect((await named(post())).status).toBe(400);
  });

  it("cronRoute takes only the cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    const route = cronRoute({}, () => ({ ran: true }));
    expect((await route(new Request(url))).status).toBe(401);
    expect((await route(new Request(url, { headers: { authorization: "Bearer s3cret" } }))).status).toBe(200);
    vi.unstubAllEnvs();
  });

  it("signedRoute hands the handler what its check found", async () => {
    const route = signedRoute<{ who: string }>({ check: async ({ request }) => (request.headers.get("x-key") === "k" ? { who: "up" } : refuse(401, "Bad signature")) }, ({ who }) => ({ who }));
    expect((await route(new Request(url))).status).toBe(401);
    expect(await (await route(new Request(url, { headers: { "x-key": "k" } }))).json()).toEqual({ who: "up" });
  });

  it("publicRoute asks nothing of the caller", async () => {
    getSessionUser.mockResolvedValue(null);
    expect((await publicRoute({}, () => ({ ok: true }))(post())).status).toBe(200);
  });
});
