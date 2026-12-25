import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fileGate } from "./gate";
import { NO_PREVIEW, PREVIEW_MAX_BYTES, previewKey, removeFiles, sweepPreviews } from "./previews";
import type { FileStore } from "./store";

// The picture of a PDF's first page (HOUP-1210) opens for whoever may open
// the PDF and nobody else, is drawn once, and goes when the PDF goes.

const MINE = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";
const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const HOUSEMATE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STRANGER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DOC = "33333333-3333-4333-8333-333333333333";
const PATH = `${MINE}/${DOC}/policy.pdf`;
const KEY = `documents/${PATH}`;
const PICTURE = `file-previews/${KEY}.webp`;

type Row = Record<string, unknown>;

let rows: Record<string, Row[]> = {};

function admin(doc: Row) {
  const tables: Record<string, Row[]> = (rows = {
    documents: [{ id: DOC, group_id: MINE, storage_path: PATH, source: "upload", deleted: false, uploaded_by: ME, ...doc }],
    group_members: [
      { group_id: MINE, user_id: ME },
      { group_id: MINE, user_id: HOUSEMATE },
      { group_id: THEIRS, user_id: STRANGER },
    ],
  });
  return {
    from(table: string) {
      const filters: [string, unknown][] = [];
      const run = () => (tables[table] ?? []).filter((r) => filters.every(([c, v]) => r[c] === v));
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => (filters.push([c, v]), q),
        like: () => q,
        order: () => q,
        range: () => q,
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: run(), error: null }),
      };
      return q;
    },
  } as never;
}

function store(name: FileStore["name"], keys: string[], size = 10) {
  const sizes = new Map(keys.map((k) => [k, size]));
  const fake: FileStore = {
    name,
    uploadUrl: async () => ({ url: "", headers: {} }),
    viewUrl: async (key) => `${name}://${key}`,
    exists: async (key) => sizes.has(key),
    size: async (key) => sizes.get(key) ?? null,
    get: async (key) => (sizes.has(key) ? new ArrayBuffer(4) : null),
    put: async (key, bytes) => void sizes.set(key, bytes.length),
    remove: async (gone) => gone.forEach((k) => sizes.delete(k)),
    list: async (prefix) => [...sizes].filter(([k]) => k.startsWith(prefix)).map(([key, n]) => ({ key, size: n })),
  };
  return Object.assign(fake, { held: () => [...sizes.keys()], drop: (key: string) => void sizes.delete(key) });
}

const drawn = () =>
  vi.fn(async (load: () => Promise<ArrayBuffer | null>) => {
    expect(await load()).toBeInstanceOf(ArrayBuffer);
    return new Uint8Array([1, 2]) as Uint8Array | null;
  });

describe("a PDF's picture", () => {
  it("is drawn on the first ask, then kept", async () => {
    const primary = store("s3", [KEY]);
    const gate = fileGate(admin({}), HOUSEMATE, { primary, fallback: null });
    const draw = drawn();
    expect(await gate.preview("documents", PATH, draw)).toBe(`s3://${PICTURE}`);
    expect(await gate.preview("documents", PATH, draw)).toBe(`s3://${PICTURE}`);
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("is drawn for a file that is still in the older store", async () => {
    const primary = store("s3", []);
    const gate = fileGate(admin({}), ME, { primary, fallback: store("supabase", [KEY]) });
    expect(await gate.preview("documents", PATH, drawn())).toBe(`s3://${PICTURE}`);
  });

  it("never opens for another household, also when it is already drawn", async () => {
    const draw = drawn();
    const gate = fileGate(admin({}), STRANGER, { primary: store("s3", [KEY, PICTURE]), fallback: null });
    expect(await gate.preview("documents", PATH, draw)).toBeNull();
    expect(draw).not.toHaveBeenCalled();
  });

  it("of a Just me file opens only for the person who uploaded it", async () => {
    const stores = { primary: store("s3", [KEY, PICTURE]), fallback: null };
    expect(await fileGate(admin({ private: true }), HOUSEMATE, stores).preview("documents", PATH, drawn())).toBeNull();
    expect(await fileGate(admin({ private: true }), ME, stores).preview("documents", PATH, drawn())).toBe(`s3://${PICTURE}`);
  });

  it("can't be asked for by its own path", async () => {
    const gate = fileGate(admin({}), ME, { primary: store("s3", [KEY, PICTURE]), fallback: null });
    expect(await gate.preview("file-previews", KEY + ".webp", drawn())).toBeNull();
    expect((await gate.viewPaths("file-previews", [`${KEY}.webp`])).size).toBe(0);
  });

  it("is not made for a file no row names, one too big, or one that can't be drawn", async () => {
    const draw = drawn();
    const at = (row: Row, primary: FileStore) => fileGate(admin(row), ME, { primary, fallback: null }).preview("documents", PATH, draw);
    expect(await at({ storage_path: `${MINE}/${DOC}/other.pdf` }, store("s3", [KEY]))).toBeNull();
    expect(await at({}, store("s3", [KEY], PREVIEW_MAX_BYTES + 1))).toBeNull();
    expect(await at({}, store("s3", []))).toBeNull();
    expect(draw).not.toHaveBeenCalled();
  });

  it("is tried once for a file that can't be drawn", async () => {
    const primary = store("s3", [KEY]);
    const gate = fileGate(admin({}), ME, { primary, fallback: null });
    const draw = vi.fn(async () => null);
    expect(await gate.preview("documents", PATH, draw)).toBeNull();
    expect(await gate.preview("documents", PATH, draw)).toBeNull();
    expect(draw).toHaveBeenCalledTimes(1);
    expect(await primary.size(PICTURE)).toBe(NO_PREVIEW.length);
  });

  it("is not given up on when the file could not be read this time", async () => {
    const primary = store("s3", [KEY]);
    expect(await fileGate(admin({}), ME, { primary, fallback: null }).preview("documents", PATH, async () => undefined)).toBeNull();
    expect(primary.held()).toEqual([KEY]);
  });

  it("is drawn once for asks that wait on each other", async () => {
    const primary = store("s3", [KEY]);
    const gate = fileGate(admin({}), ME, { primary, fallback: null });
    const url = await gate.preview("documents", PATH, async (load) => {
      // Another ask finished first.
      await primary.put(PICTURE, new Uint8Array([1, 2]), "image/webp");
      expect(await load()).toBeNull();
      return undefined;
    });
    expect(url).toBe(`s3://${PICTURE}`);
  });

  it("is not kept when the file was deleted while it was drawn", async () => {
    const primary = store("s3", [KEY]);
    const url = await fileGate(admin({}), ME, { primary, fallback: null }).preview("documents", PATH, async () => {
      primary.drop(KEY);
      return new Uint8Array([1, 2]);
    });
    expect(url).toBeNull();
    expect(primary.held()).toEqual([]);
  });

  it("is not handed out when the file became Just me while it was drawn", async () => {
    const stores = { primary: store("s3", [KEY]), fallback: null };
    const url = await fileGate(admin({}), HOUSEMATE, stores).preview("documents", PATH, async () => {
      Object.assign(rows.documents[0], { private: true });
      return new Uint8Array([1, 2]);
    });
    expect(url).toBeNull();
  });

  it("goes when the file goes, after it, from both stores", async () => {
    const primary = store("s3", [KEY, PICTURE]);
    const fallback = store("supabase", [KEY]);
    const order: string[] = [];
    for (const s of [primary, fallback]) {
      const remove = s.remove;
      s.remove = async (keys) => (order.push(...keys), remove(keys));
    }
    expect(await fileGate(admin({}), ME, { primary, fallback }).removePath("documents", PATH)).toBe(true);
    expect([...primary.held(), ...fallback.held()]).toEqual([]);
    expect(order).toEqual([KEY, KEY, PICTURE, PICTURE]);
  });

  it("never keeps its file, or other pictures, when it can't be deleted", async () => {
    const other = KEY.replace("policy", "lease");
    const primary = store("s3", [KEY, PICTURE, other, previewKey(other)!]);
    const remove = primary.remove;
    primary.remove = async (keys) => {
      if (keys.includes(PICTURE)) throw new Error("no such bucket");
      return remove(keys);
    };
    await removeFiles({ primary, fallback: null }, [KEY, other]);
    expect(primary.held()).toEqual([PICTURE]);
  });

  it("is swept up when an app deleted the file from the bucket itself", async () => {
    const older = KEY.replace("policy", "lease");
    const primary = store("s3", [KEY, PICTURE, previewKey(older)!, PICTURE.replace("policy", "gone")]);
    expect(await sweepPreviews({ primary, fallback: store("supabase", [older]) })).toBe(1);
    expect(primary.held()).toEqual([KEY, PICTURE, previewKey(older)]);
  });

  it("is only for PDFs, in the areas that hold them", () => {
    expect(previewKey("cost-documents/g/i/Bill.PDF")).toBe("file-previews/cost-documents/g/i/Bill.PDF.webp");
    expect(previewKey("documents/g/i/photo.jpg")).toBeNull();
    expect(previewKey("recipe-photos/g/i/a.pdf")).toBeNull();
  });
});

// A store's own remove() leaves the file's picture behind.
it("files are deleted through removeFiles only", () => {
  const src = path.resolve(__dirname, "../..");
  const direct = (readdirSync(src, { recursive: true }) as string[])
    .map((f) => f.split(path.sep).join("/"))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && f !== "lib/files/previews.ts")
    .flatMap((f) => (readFileSync(path.join(src, f), "utf8").match(/\b(?:primary|fallback|store)\??\.remove\(.*/g) ?? []).map((line) => `${f}: ${line}`));
  // The gate drops a picture it has just drawn for a file that went meanwhile.
  expect(direct).toEqual(["lib/files/gate.ts: primary.remove([picture]);"]);
});
