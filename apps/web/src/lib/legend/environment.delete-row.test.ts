// A row that leaves a store leaves the browser's saved copy too (HOUP-1084).
// The real plugin over a fake IndexedDB: it saves "<prefixID>/<id>" and
// deletes "<id>", so before the fix every deleted or hidden row was back at
// the next page load.
import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import type { ObservablePersistPlugin, PersistOptions } from "@legendapp/state/sync";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const TABLE = "household_tasks";

function savedKeys(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("HomeUp");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const all = open.result.transaction(TABLE).objectStore(TABLE).getAllKeys();
      all.onsuccess = () => resolve(all.result.map(String));
    };
  });
}

it("deletes a row by the name it was saved under, in this copy only", async () => {
  await import("./environment");
  const { getStoreEnvironment } = await import("@homeup/core");
  const ann = getStoreEnvironment().getPersistConfig(TABLE, "g") as unknown as PersistOptions & { plugin: ObservablePersistPlugin };
  const ben = getStoreEnvironment().getPersistConfig(TABLE, "g.ben") as unknown as PersistOptions & { plugin: ObservablePersistPlugin };
  const { plugin } = ann;
  await plugin.initialize?.({} as never);
  await plugin.loadTable?.(TABLE, ann as never);

  const save = (config: PersistOptions, id: string, valueAtPath: unknown) =>
    plugin.set(TABLE, [{ path: [id], pathTypes: ["object"], valueAtPath, prevAtPath: undefined }], config as never);
  await save(ann, "t1", { id: "t1", title: "Bins" });
  await save(ann, "t2", { id: "t2", title: "Surprise" });
  await save(ben, "t2", { id: "t2", title: "Surprise" });
  await save(ann, "t2", undefined);
  await vi.waitFor(async () => expect(await savedKeys()).toEqual(["g.ben/t2", "g/t1"]));
});
