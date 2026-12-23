// @vitest-environment jsdom
// What this browser forgets when someone signs out (HOUP-1086).
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/lib/legend/environment";
import { SignOutForm } from "@/components/sign-out-form";
import { readDataCacheSnapshot, writeDataCacheSnapshot } from "@/lib/legend/data-cache-snapshot";
import { STORES, getAll, putAll } from "@/lib/offline-store";
import { arriveOnDevice } from "./device-person-web";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const order: string[] = [];
const kept = new Set<string>();

beforeEach(() => {
  order.length = 0;
  kept.clear();
  for (const name of ["pages", "apis", "supabase-api-cache", "serwist-precache-v2"]) kept.add(name);
  localStorage.clear();
  vi.stubGlobal("caches", { keys: async () => [...kept], delete: async (name: string) => kept.delete(name) });
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ unsubscribe: async () => !!order.push("unsubscribe") }) } }) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("SignOutForm", () => {
  it("ends pushes and forgets saved answers, then posts to /logout", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await arriveOnDevice("ann");
    writeDataCacheSnapshot({ group: null, groupMembers: [], memberProfiles: {}, userSettings: null, currentUserId: "ann" });
    localStorage.setItem("homeup:hero-cal-events:v1:week", '[{"title":"Doctor"}]');
    await putAll(STORES.groups, [{ id: "g" }]);
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => void order.push("logout"));

    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    act(() => root.render(<SignOutForm><button type="submit">Sign out</button></SignOutForm>));
    host.querySelector("button")!.click();
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce());

    expect(order).toEqual(["unsubscribe", "logout"]);
    expect([...kept]).toEqual(["serwist-precache-v2"]);
    expect(readDataCacheSnapshot()).toBeNull();
    expect(localStorage.getItem("homeup:hero-cal-events:v1:week")).toBeNull();
    expect(await getAll(STORES.groups)).toEqual([]);
    act(() => root.unmount());
  });
});
