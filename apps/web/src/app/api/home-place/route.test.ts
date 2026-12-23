import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getSessionUserMock = vi.fn();
const lookupRefusalMock = vi.fn(async (): Promise<Response | null> => null);
vi.mock("@/lib/limits", () => ({ lookupRefusal: lookupRefusalMock }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: getSessionUserMock }));

const forwardMock = vi.fn();
const reverseMock = vi.fn();
vi.mock("@/lib/gateways/maps", () => ({
  geocodeHomePlace: (...args: unknown[]) => forwardMock(...args),
  reverseGeocodeHomePlace: (...args: unknown[]) => reverseMock(...args),
}));

function req(params: Record<string, string>): NextRequest {
  const url = new URL("https://example.com/api/home-place");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return new NextRequest(url);
}

const place = { lat: 32.8, lng: 35, label: "Rose Street, Haifa, Israel", country: "IL" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/home-place", () => {
  it("401s without a session user", async () => {
    getSessionUserMock.mockResolvedValue(null);
    const { GET } = await import("./route");
    expect((await GET(req({ q: "Haifa" }))).status).toBe(401);
  });

  it("400s with neither a query nor a point", async () => {
    getSessionUserMock.mockResolvedValue({ id: "u1" });
    const { GET } = await import("./route");
    expect((await GET(req({ q: "  " }))).status).toBe(400);
  });

  it("finds a typed place, trying the device's country first", async () => {
    getSessionUserMock.mockResolvedValue({ id: "u1" });
    forwardMock.mockResolvedValue(place);
    const { GET } = await import("./route");
    const res = await GET(req({ q: "Rose Street Haifa", country: "IL" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(place);
    expect(forwardMock).toHaveBeenCalledWith("Rose Street Haifa", "IL");
  });

  it("names the point the person is at", async () => {
    getSessionUserMock.mockResolvedValue({ id: "u1" });
    reverseMock.mockResolvedValue(place);
    const { GET } = await import("./route");
    const res = await GET(req({ lat: "32.8", lng: "35" }));
    expect(res.status).toBe(200);
    expect(reverseMock).toHaveBeenCalledWith(32.8, 35);
  });

  it("asks nothing once the person is past the limit", async () => {
    getSessionUserMock.mockResolvedValue({ id: "u1" });
    lookupRefusalMock.mockResolvedValueOnce(new Response(null, { status: 429 }));
    const { GET } = await import("./route");
    expect((await GET(req({ q: "Haifa" }))).status).toBe(429);
    expect(forwardMock).not.toHaveBeenCalled();
  });

  it("404s when nothing matches", async () => {
    getSessionUserMock.mockResolvedValue({ id: "u1" });
    forwardMock.mockResolvedValue(null);
    const { GET } = await import("./route");
    expect((await GET(req({ q: "nowhere" }))).status).toBe(404);
  });
});
