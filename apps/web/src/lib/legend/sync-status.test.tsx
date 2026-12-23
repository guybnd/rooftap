// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALL_MODULE_IDS,
  GROUP_STORES,
  configureStoreEnvironment,
  resetModulesStore,
  setModuleRows,
  type GroupModuleRow,
  type ModuleId,
} from "@homeup/core";

// Modules (.docs/modules.md, step 8): the app-wide bootstrap activates only
// the stores of modules that are on, and a module switched on starts its
// stores without a reload. The fake client records which tables are pulled,
// and for which household.
const opened = new Map<string, string[]>();

// A new household for each test: a store runs once per household.
let group = { id: "" };
vi.mock("@/lib/data-cache", () => ({ useDataCache: () => ({ group }) }));

const channel = () => {
  const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} };
  return c;
};
configureStoreEnvironment({
  supabase: {
    from: (table: string) => {
      const q: Record<string, unknown> = {
        eq: (column: string, value: string) => {
          if (column === "group_id") opened.set(table, [...(opened.get(table) ?? []), value]);
          return q;
        },
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
      };
      for (const m of ["select", "gt", "order", "limit"]) q[m] = () => q;
      return q;
    },
    channel,
  } as never,
  getPersistConfig: () => ({}),
  isOnline: () => true,
  isForeground: () => true,
  subscribeReconnect: () => () => {},
  subscribeForeground: () => () => {},
  keyValue: { getItem: () => null, setItem: () => {} },
  randomUUID: () => crypto.randomUUID(),
});

import { LegendSyncBootstrap } from "./sync-status";

const rowsWithOff = (...off: ModuleId[]): GroupModuleRow[] =>
  ALL_MODULE_IDS.map((id) => ({
    group_id: "group-a",
    module_id: id,
    enabled: !off.includes(id),
    updated_by: null,
    updated_at: "2026-10-18T00:00:00Z",
  }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  opened.clear();
  group = { id: crypto.randomUUID() };
  container = document.createElement("div");
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  resetModulesStore();
});

async function mount() {
  await act(async () => root.render(<LegendSyncBootstrap />));
}

describe("LegendSyncBootstrap", () => {
  it("activates every store with every module on", async () => {
    setModuleRows(rowsWithOff());
    await mount();
    // All of them, places and contacts too: a hand-kept list left 27 out, and
    // what was added offline there waited until somebody opened its page.
    expect([...opened.keys()].sort()).toEqual([...GROUP_STORES.keys()].sort());
    expect(opened.get("household_tasks")).toEqual([group.id]);
  });

  it("skips the stores of switched-off modules", async () => {
    setModuleRows(rowsWithOff("groceries", "search"));
    await mount();
    expect(opened.has("grocery_items")).toBe(false);
    expect(opened.has("apartments")).toBe(false);
    expect(opened.has("appointments")).toBe(false);
    expect(opened.has("cost_items")).toBe(true);
  });

  it("keeps tasks syncing for reminders while Costs is on, even with Tasks off", async () => {
    setModuleRows(rowsWithOff("household"));
    await mount();
    expect(opened.has("household_tasks")).toBe(true);
  });

  it("starts a module's stores when it is switched on, without remounting", async () => {
    setModuleRows(rowsWithOff("groceries"));
    await mount();
    expect(opened.has("grocery_items")).toBe(false);
    await act(async () => setModuleRows(rowsWithOff()));
    expect(opened.get("grocery_items")).toEqual([group.id]);
  });
});
