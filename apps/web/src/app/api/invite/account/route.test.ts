import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ rpc: 0, created: [] as { email: string; email_confirm: boolean }[] }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async () => (calls.rpc++, { data: true, error: null }),
    auth: {
      admin: {
        createUser: async (u: { email: string; email_confirm: boolean }) => (calls.created.push(u), { data: { user: { id: "u" } }, error: null }),
      },
    },
  }),
}));

import { POST } from "./route";

const TOKEN = "0123456789abcdef0123456789abcdef";
const post = (identifier: string) =>
  POST(new Request("https://app.test/api/invite/account", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: TOKEN, identifier, password: "long enough pw", displayName: "Noa" }),
  }));

beforeEach(() => {
  calls.rpc = 0;
  calls.created = [];
  vi.unstubAllEnvs();
});

describe("POST /api/invite/account", () => {
  it("never makes a confirmed account for a real email on a server with open sign-up", async () => {
    vi.stubEnv("ROOFTAP_MEMBER_EMAIL_ACCOUNTS", "");
    const res = await post("someone@gmail.com");
    expect(res.status).toBe(403);
    expect((await res.json()).confirmByEmail).toBe(true);
    expect(calls.created).toEqual([]);
    expect(calls.rpc).toBe(0);
  });

  it("still makes a username account at once", async () => {
    const res = await post("noa");
    expect(res.status).toBe(201);
    expect(calls.created[0].email).toBe("noa@homeup.local");
  });

  it("makes an email account where the server allows it (self-host)", async () => {
    vi.stubEnv("ROOFTAP_MEMBER_EMAIL_ACCOUNTS", "on");
    const res = await post("someone@gmail.com");
    expect(res.status).toBe(201);
  });
});
