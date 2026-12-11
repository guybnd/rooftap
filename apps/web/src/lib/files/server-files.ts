import { defaultStores, type FileStore, type GateStores } from "./store";

// Files that server code names itself (HOUP-849): an Assistant photo slot, a
// recipe picture the server shrank, a household's files on account delete.
// The caller has already checked who may touch the path; these helpers only
// know where a file is. New files go to the primary store; reads and
// deletes also look in the fallback, which holds files not copied yet.
// Requests from the apps never reach these: they go through fileGate.

type Admin = Parameters<typeof defaultStores>[0];

export function serverFiles(admin: Admin, stores: GateStores = defaultStores(admin)) {
  const all = [stores.primary, ...(stores.fallback ? [stores.fallback] : [])];
  const key = (area: string, path: string) => `${area}/${path}`;

  async function holder(k: string): Promise<FileStore | null> {
    for (const store of all) if (await store.exists(k)) return store;
    return null;
  }

  return {
    /** Where a new file goes, for callers that report it. */
    primaryName: stores.primary.name,

    async put(area: string, path: string, bytes: Uint8Array, mimeType: string): Promise<void> {
      await stores.primary.put(key(area, path), bytes, mimeType);
    },

    async uploadUrl(area: string, path: string, mimeType: string, sizeBytes: number, expiresIn: number) {
      return stores.primary.uploadUrl(key(area, path), mimeType, sizeBytes, expiresIn);
    },

    /** The file's bytes from whichever store holds it, or null. */
    async get(area: string, path: string): Promise<ArrayBuffer | null> {
      // A store that fails is skipped: the other may hold a copy. Only when
      // every store failed does the error reach the caller.
      let failure: unknown = null;
      for (const store of all) {
        try {
          const bytes = await store.get(key(area, path));
          if (bytes) return bytes;
        } catch (e) {
          failure = e;
        }
      }
      if (failure) throw failure;
      return null;
    },

    /** Short-lived links by path; a file in no store has none. */
    async viewUrls(area: string, paths: readonly string[], expiresIn: number): Promise<Map<string, string>> {
      const out = new Map<string, string>();
      await Promise.all(
        [...new Set(paths)].map(async (path) => {
          const store = await holder(key(area, path));
          const url = store ? await store.viewUrl(key(area, path), expiresIn) : null;
          if (url) out.set(path, url);
        })
      );
      return out;
    },

    /** Deletes from every store; a file that is already gone is fine. */
    async remove(area: string, paths: readonly string[]): Promise<void> {
      if (!paths.length) return;
      const keys = paths.map((p) => key(area, p));
      // Each store on its own, so one that fails doesn't keep the other's copy.
      const results = await Promise.allSettled(all.map((store) => store.remove(keys)));
      const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (failed) throw failed.reason;
    },

    /** Paths (relative to the area) under a folder, from every store, without repeats. */
    async list(area: string, folder: string): Promise<string[]> {
      const prefix = key(area, folder.replace(/\/$/, "")) + "/";
      const found = new Set<string>();
      for (const store of all) for (const o of await store.list(prefix)) found.add(o.key.slice(area.length + 1));
      return [...found];
    },
  };
}

export type ServerFiles = ReturnType<typeof serverFiles>;
