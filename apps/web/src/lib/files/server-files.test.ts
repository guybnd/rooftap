import { describe, expect, it } from "vitest";
import { serverFiles } from "./server-files";
import type { FileStore } from "./store";

// Files the server names itself (HOUP-849): new ones go to the primary store,
// reads and links find a file in either store, deletes clear both.

function fakeStore(name: FileStore["name"], keys: string[]): FileStore & { keys: Set<string> } {
  const set = new Set(keys);
  return {
    name,
    keys: set,
    uploadUrl: async (key) => ({ url: `${name}://put/${key}`, headers: {} }),
    viewUrl: async (key) => `${name}://get/${key}`,
    exists: async (key) => set.has(key),
    size: async (key) => (set.has(key) ? 1 : null),
    get: async (key) => (set.has(key) ? new TextEncoder().encode(name).buffer : null),
    put: async (key) => void set.add(key),
    remove: async (keys) => keys.forEach((k) => set.delete(k)),
    list: async (prefix) => [...set].filter((k) => k.startsWith(prefix)).map((key) => ({ key, size: 1 })),
  };
}

const setup = () => {
  const primary = fakeStore("s3", ["recipe-photos/g/new.jpg", "assistant-photos/g/2026-12-01/a.jpg"]);
  const fallback = fakeStore("supabase", ["recipe-photos/g/old.jpg", "assistant-photos/g/2026-12-01/a.jpg", "assistant-photos/g/2026-12-02/b.jpg"]);
  return { primary, fallback, files: serverFiles({} as never, { primary, fallback }) };
};

describe("serverFiles", () => {
  it("puts new files in the primary store", async () => {
    const { primary, fallback, files } = setup();
    await files.put("recipe-photos", "g/x.jpg", new Uint8Array(1), "image/jpeg");
    expect(primary.keys.has("recipe-photos/g/x.jpg")).toBe(true);
    expect(fallback.keys.has("recipe-photos/g/x.jpg")).toBe(false);
  });

  it("reads and links a file from whichever store holds it, the primary first", async () => {
    const { files } = setup();
    expect(new TextDecoder().decode((await files.get("recipe-photos", "g/old.jpg"))!)).toBe("supabase");
    expect(new TextDecoder().decode((await files.get("assistant-photos", "g/2026-12-01/a.jpg"))!)).toBe("s3");
    expect(await files.get("recipe-photos", "g/none.jpg")).toBeNull();
    const urls = await files.viewUrls("recipe-photos", ["g/new.jpg", "g/old.jpg", "g/none.jpg"], 60);
    expect(Object.fromEntries(urls)).toEqual({ "g/new.jpg": "s3://get/recipe-photos/g/new.jpg", "g/old.jpg": "supabase://get/recipe-photos/g/old.jpg" });
  });

  it("lists a folder across both stores once, and deletes from both", async () => {
    const { primary, fallback, files } = setup();
    const listed = await files.list("assistant-photos", "g");
    expect(listed.sort()).toEqual(["g/2026-12-01/a.jpg", "g/2026-12-02/b.jpg"]);
    await files.remove("assistant-photos", listed);
    expect([...primary.keys, ...fallback.keys].some((k) => k.startsWith("assistant-photos/"))).toBe(false);
  });
});
