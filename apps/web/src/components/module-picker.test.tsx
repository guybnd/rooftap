// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getModulesSnapshot, MODULES, resetModulesStore, setModuleRows, type GroupModuleRow } from "@homeup/core";

// The welcome flow (.docs/modules.md, step 9; core welcome-flow.ts) shows
// once, to the owner of a household that has never chosen: it names the
// household, picks the tiles (Everyday, the defaults, to start), takes the
// address and shows the invite link. Whatever it saves for the tiles (the
// ticks, on finishing or skipping) is a row per module.
const cache = vi.hoisted(() => ({
  group: { id: "group-a", name: "My Group", home_address: null } as { id: string; name: string; home_address: string | null } | null,
  isGroupOwner: true,
  currentUserId: "user-1",
  pendingInvitations: [] as unknown[],
  memberProfiles: { "user-1": { email: "guy@example.com", name: "Guy Banda", avatar: null } },
  groupMembers: [{ user_id: "user-1" }],
  refresh: vi.fn(async () => {}),
}));
const upsert = vi.hoisted(() => vi.fn(async () => ({ error: null as { message: string } | null })));
const update = vi.hoisted(() => vi.fn((_row: Record<string, unknown>) => ({ eq: () => ({ select: async () => ({ data: [{ id: "group-a" }], error: null }) }) })));
const rpc = vi.hoisted(() => vi.fn(async () => ({ data: [{ token: "tok123", expires_at: "2027-01-01" }], error: null })));

vi.mock("@/lib/data-cache", () => ({ useDataCache: () => cache }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: () => ({ upsert, update }), rpc }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a> }));

import { ModulePicker } from "./module-picker";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(cache, { group: { id: "group-a", name: "My Group", home_address: null }, isGroupOwner: true, pendingInvitations: [] });
  upsert.mockClear();
  update.mockClear();
  global.fetch = vi.fn(async () => new Response(JSON.stringify({ lat: 32.8, lng: 35, label: "Rose Street, Haifa, Israel", country: "IL" }), { headers: { "content-type": "application/json" } })) as typeof fetch;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetModulesStore();
});

async function mount() {
  await act(async () => root.render(<ModulePicker />));
}

const button = (text: string) => Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.startsWith(text));
const radio = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find((b) => b.textContent?.includes(label));
const card = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')).find((b) => b.textContent?.startsWith(label));
const click = async (el: HTMLElement | undefined) => {
  await act(async () => el!.click());
};
const typeInto = async (value: string) => {
  const input = document.querySelector<HTMLInputElement>("[role=dialog] input")!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const saved = () =>
  Object.fromEntries((upsert.mock.calls[0] as unknown as [GroupModuleRow[]])[0].map((r) => [r.module_id, r.enabled]));
const defaults = Object.fromEntries(MODULES.map((m) => [m.id, m.defaultEnabled]));

describe("ModulePicker", () => {
  it("opens on naming the home, with a real name in place of My Group", async () => {
    setModuleRows([]);
    await mount();
    expect(document.body.textContent).toContain("Welcome to Rooftap, Guy");
    expect(document.querySelector<HTMLInputElement>("[role=dialog] input")?.value).toBe("Guy's home");
    expect(document.body.textContent).toContain("1 of 4");
  });

  it("stays away for a household that has chosen, a member, or someone with an invitation", async () => {
    setModuleRows([{ group_id: "group-a", module_id: "household", enabled: true, updated_by: null, updated_at: "" }]);
    await mount();
    expect(button("Next")).toBeUndefined();

    act(() => setModuleRows([]));
    cache.isGroupOwner = false;
    await mount();
    expect(button("Next")).toBeUndefined();

    cache.isGroupOwner = true;
    cache.pendingInvitations = [{ id: "inv-1" }];
    await mount();
    expect(button("Next")).toBeUndefined();
  });

  it("walks every step: saves the name, the place with its country, then the tiles as a row per module", async () => {
    setModuleRows([]);
    await mount();
    await typeInto("The Banda home");
    await click(button("Next"));
    expect(update).toHaveBeenCalledWith({ name: "The Banda home" });

    expect(card("Groceries")?.getAttribute("aria-checked")).toBe(String(defaults.groceries));
    await click(card("Groceries"));
    await click(card("Checklists"));
    await click(button("Next,"));

    expect(document.body.textContent).toContain("Where is home?");
    await typeInto("Rose Street Haifa");
    await click(button("Next"));
    expect(update).toHaveBeenLastCalledWith({ home_address: "Rose Street, Haifa, Israel", home_lat: 32.8, home_lng: 35, region: "IL" });

    expect(document.body.textContent).toContain("Who lives here?");
    expect(document.body.textContent).toContain("/join/tok123");
    expect(upsert).not.toHaveBeenCalled();
    await click(button("I will invite them later"));
    expect(saved()).toEqual({ ...defaults, groceries: !defaults.groceries, checklists: false });
    expect(getModulesSnapshot().rows).toHaveLength(MODULES.length);

    expect(document.body.textContent).toContain("The Banda home is ready");
    await click(button("Open my home"));
    expect(button("Open my home")).toBeUndefined();
  });

  it("a set saves its tiles", async () => {
    setModuleRows([]);
    await mount();
    await click(button("Next"));
    await click(radio("Moving"));
    await click(button("Skip"));
    expect(saved()).toMatchObject({ search: true, setup: true });
  });

  it("Skip on the first step keeps a real name and the default tiles, and closes", async () => {
    setModuleRows([]);
    await mount();
    await click(button("Skip"));
    expect(update).toHaveBeenCalledWith({ name: "Guy's home" });
    expect(saved()).toEqual(defaults);
    expect(button("Next")).toBeUndefined();
  });

  it("an address it cannot find stays on the step with a note; Not now goes on", async () => {
    setModuleRows([]);
    global.fetch = vi.fn(async () => new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: { "content-type": "application/json" } })) as typeof fetch;
    await mount();
    await click(button("Next"));
    await click(button("Next,"));
    await typeInto("Nowhere at all");
    await click(button("Next"));
    expect(document.body.textContent).toContain("We couldn't find that place");
    await click(button("Not now"));
    expect(document.body.textContent).toContain("Who lives here?");
  });

  it("offers a look around the sample home that links back", async () => {
    setModuleRows([]);
    await mount();
    const link = Array.from(document.querySelectorAll("a")).find((a) => a.textContent === "Look around a sample home first");
    expect(link?.getAttribute("href")).toContain("/demo/?live=1&back=");
  });

  it("ticking Google Calendar ticks Calendar and locks it", async () => {
    setModuleRows([]);
    await mount();
    await click(button("Next"));
    await click(card("Calendar"));
    expect(card("Calendar")?.getAttribute("aria-checked")).toBe("false");
    await click(card("Google Calendar"));
    expect(card("Calendar")?.getAttribute("aria-checked")).toBe("true");
    expect(card("Calendar")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("a refused tiles save keeps the flow open with the ticks kept", async () => {
    setModuleRows([]);
    upsert.mockResolvedValueOnce({ error: { message: "offline" } });
    await mount();
    await click(button("Next"));
    await click(card("Groceries"));
    await click(button("Next,"));
    await click(button("Not now"));
    await click(button("I will invite them later"));
    expect(getModulesSnapshot().rows).toEqual([]);
    expect(document.body.textContent).toContain("Who lives here?");
    await click(document.querySelector<HTMLButtonElement>("[aria-label=Back]")!);
    await click(document.querySelector<HTMLButtonElement>("[aria-label=Back]")!);
    expect(card("Groceries")?.getAttribute("aria-checked")).toBe(String(!defaults.groceries));
  });
});
