import { describe, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => vi.fn(() => { throw new Error("no admin in this test"); }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: async () => ({ id: "u1" }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: admin }));

import { POST } from "./route";

describe("POST /api/account/delete", () => {
  it("refuses a cross-site form body that is not JSON", async () => {
    const res = await POST(new Request("https://app.test/api/account/delete", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ confirm: "delete" }),
    }));
    expect(res.status).toBe(415);
    expect(admin).not.toHaveBeenCalled();
  });
});
