import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_MODULE_IDS } from "@homeup/core";
import { MCP_TOOLS } from "@/lib/mcp-tools";

// HOUP-1102: each connected app's own level, end to end through the real POST
// handler, for an app that signed in and for a bot API key.
let access: unknown;
let settingsRow: Record<string, unknown> | null = null;
let sharedDevice = false;
const inserted: string[] = [];

function chainable(row: unknown, table = "") {
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "is", "limit", "update"]) builder[m] = () => builder;
  builder.insert = () => {
    inserted.push(table);
    return builder;
  };
  builder.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  builder.single = builder.maybeSingle = async () => ({ data: row, error: null });
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      const level = access === undefined ? {} : { access };
      if (table === "oauth_tokens") {
        return chainable({ id: "tok-1", user_id: "user-a", revoked_at: null, access_expires_at: new Date(Date.now() + 60_000).toISOString(), shared_device: sharedDevice, ...level });
      }
      if (table === "personal_access_tokens") return chainable({ id: "pat-1", user_id: "user-a", revoked_at: null, ...level });
      if (table === "group_members") return chainable({ group_id: "group-a" });
      if (table === "user_settings") return chainable(settingsRow);
      if (table === "group_modules") {
        return { select: () => ({ eq: async () => ({ data: ALL_MODULE_IDS.map((id) => ({ module_id: id, enabled: true })), error: null }) }) };
      }
      return chainable(null, table);
    },
  }),
}));

import { POST } from "./route";

const rpc = (token: string, method: string, params?: unknown) =>
  POST(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }),
    }),
  ).then((r) => r.json());
const names = async (token: string) => (await rpc(token, "tools/list")).result.tools.map((t: { name: string }) => t.name).sort();

const ALL = MCP_TOOLS.map((t) => t.name).sort();
const READ = MCP_TOOLS.filter((t) => t.kind === "read").map((t) => t.name).sort();
const FILES = [...READ, ...MCP_TOOLS.filter((t) => t.addsFile).map((t) => t.name)].sort();

beforeEach(() => {
  access = undefined;
  settingsRow = null;
  sharedDevice = false;
  inserted.length = 0;
});

describe.each([
  ["a signed-in app", "rt_oat_access-test"],
  ["a bot API key", "houp_pat_access-test"],
])("%s's own access level", (_who, token) => {
  it("gets the tools of its level and no others", async () => {
    access = "read";
    expect(await names(token)).toEqual(READ);
    access = "files";
    expect(await names(token)).toEqual(FILES);
    access = "full";
    expect(await names(token)).toEqual(ALL);
  });

  it("keeps every tool when it was connected before the levels, and only reads on an unknown level", async () => {
    expect(await names(token)).toEqual(ALL);
    access = "owner";
    expect(await names(token)).toEqual(READ);
  });

  it("can't call a tool outside its level by name", async () => {
    for (const [level, tool] of [["read", "create_task"], ["read", "upload_document"], ["files", "create_task"], ["files", "delete_task"], ["files", "link_document"]]) {
      access = level;
      const body = await rpc(token, "tools/call", { name: tool, arguments: { title: "x" } });
      expect(body.error ?? body.result?.isError, `${level} ${tool}`).toBeTruthy();
    }
    expect(inserted).toEqual([]);
  });

  it("never gets more than the person's own settings allow", async () => {
    access = "full";
    settingsRow = { mcp_enabled: true, mcp_read_only: true, mcp_allowed_tools: null };
    expect(await names(token)).toEqual(READ);
    settingsRow = { mcp_enabled: true, mcp_read_only: false, mcp_allowed_tools: ["get_tasks", "delete_task", "upload_document"] };
    expect(await names(token)).toEqual(["delete_task", "get_tasks", "upload_document"]);
    access = "files";
    expect(await names(token)).toEqual(["get_tasks", "upload_document"]);
  });
});

it("a shared device on read and add files still can't add files", async () => {
  access = "files";
  sharedDevice = true;
  expect(await names("rt_oat_access-test")).toEqual(READ.filter((n) => n !== "read_document"));
});
