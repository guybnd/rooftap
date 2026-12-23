// "Today" in what the model reads is the person's own day: at 9 am in Sydney
// the server's UTC day is still yesterday, which put "tonight" a day early.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const parse = vi.hoisted(() => vi.fn());
const zone = vi.hoisted(() => ({ timezone: "Australia/Sydney" as string | null }));
vi.mock("@/lib/ai/providers", async (original) => ({ ...(await original<object>()), runStructuredParse: parse }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: async () => ({ id: "ava" }) }));
vi.mock("@/lib/server-modules", () => ({ requireModules: async () => null }));
vi.mock("@/lib/ai/access", () => ({
  AiBlockedError: class extends Error {},
  aiBlockedResponse: () => new Response(null, { status: 402 }),
  resolveAiKey: async () => ({ provider: "gemini", apiKey: "k" }),
  recordAiRead: async () => {},
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: zone }) }) }) }) }),
}));

beforeEach(() => {
  parse.mockReset().mockResolvedValue({ title: "Gig", start_date: "2026-12-24" });
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T22:00:00Z") });
});
afterEach(() => void vi.useRealTimers());

it.each([
  ["parse-event", () => import("@/app/api/parse-event/route")],
  ["parse-bins", () => import("@/app/api/parse-bins/route")],
])("%s reads dates from the person's own today", async (name, route) => {
  const { POST } = await route();
  const ask = async (timezone: string | null) => {
    zone.timezone = timezone;
    const body = JSON.stringify({ images: ["data:image/png;base64,abc"] });
    const res = await POST(new Request(`https://example.com/api/${name}`, { method: "POST", body, headers: { "content-type": "application/json" } }));
    expect(res.status).toBe(200);
    return parse.mock.lastCall![1].userText as string;
  };
  expect(await ask("Australia/Sydney")).toContain("Today is 2026-12-24.");
  expect(await ask("America/New_York")).toContain("Today is 2026-12-23.");
});
