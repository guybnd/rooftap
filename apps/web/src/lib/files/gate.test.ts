import { describe, expect, it, vi } from "vitest";

// The file gate's proof (HOUP-848): for every kind of hosted file, a member
// of another household gets nothing, a private file is only for its person,
// a path a member wrote into a row can't reach outside the household, and an
// upload can only land in the person's own household folder. A new kind in
// FILE_KINDS fails "every kind has a case" until it gets one here.

vi.mock("@/lib/document-files", () => ({ documentUploadRefusal: async () => null }));

import { fileGate, type GateStores } from "./gate";
import { FILE_KINDS, type FileKindId, type FileRef } from "./kinds";
import type { FileStore } from "./store";

const MINE = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";
const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const HOUSEMATE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STRANGER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row = Record<string, unknown>;

function fakeAdmin(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: [string, unknown][] = [];
      const run = () => (tables[table] ?? []).filter((r) => filters.every(([c, v]) => (v && typeof v === "object" && "contains" in v ? (v.contains as unknown[]).every((x) => ((r[c] as unknown[]) ?? []).includes(x)) : r[c] === v)));
      const q = {
        select: () => q,
        eq: (col: string, val: unknown) => {
          filters.push([col, val]);
          return q;
        },
        contains: (col: string, vals: unknown[]) => (filters.push([col, { contains: vals }]), q),
        not: () => q,
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => resolve({ data: run(), error: null }),
      };
      return q;
    },
  };
}

function fakeStore(name: FileStore["name"], keys: string[]): FileStore & { keys: Set<string> } {
  const set = new Set(keys);
  return {
    name,
    keys: set,
    uploadUrl: async (key) => ({ url: `${name}://put/${key}`, headers: {} }),
    viewUrl: async (key) => `${name}://get/${key}`,
    exists: async (key) => set.has(key),
    get: async (key) => (set.has(key) ? new ArrayBuffer(1) : null),
    put: async (key) => void set.add(key),
    remove: async (keys) => keys.forEach((k) => set.delete(k)),
    list: async () => [],
  };
}

const members = [
  { group_id: MINE, user_id: ME },
  { group_id: MINE, user_id: HOUSEMATE },
  { group_id: THEIRS, user_id: STRANGER },
];

/**
 * One case per kind: a file of MINE's household, plus a way to make its row's
 * path point somewhere else, and the item an upload is for.
 */
interface Case {
  tables: Record<string, Row[]>;
  ref: FileRef;
  key: string;
  setPath(tables: Record<string, Row[]>, path: string): void;
  uploadItem: string;
  otherItem: string;
  mimeType: string;
  /** A version of the tables where the file is private to HOUSEMATE, when the kind has private files. */
  privateTo?: (tables: Record<string, Row[]>) => void;
}

const CASES: Record<FileKindId, () => Case> = {
  document: () => ({
    tables: {
      documents: [{ id: id(1), group_id: MINE, storage_path: `${MINE}/${id(1)}/a.pdf`, source: "upload", deleted: false, uploaded_by: ME }],
    },
    ref: { id: id(1) },
    key: `documents/${MINE}/${id(1)}/a.pdf`,
    setPath: (t, p) => void (t.documents[0].storage_path = p),
    uploadItem: id(9),
    otherItem: "not-a-uuid",
    mimeType: "application/pdf",
  }),
  "cost-document": () => ({
    tables: {
      cost_items: [
        { id: id(2), group_id: MINE, deleted: false },
        { id: id(3), group_id: THEIRS, deleted: false },
      ],
      cost_documents: [{ id: id(4), cost_item_id: id(2), storage_path: `${MINE}/${id(2)}/bill.pdf` }],
    },
    ref: { id: id(4) },
    key: `cost-documents/${MINE}/${id(2)}/bill.pdf`,
    setPath: (t, p) => void (t.cost_documents[0].storage_path = p),
    uploadItem: id(2),
    otherItem: id(3),
    mimeType: "application/pdf",
  }),
  "grocery-receipt": () => ({
    tables: {
      grocery_sessions: [
        { id: id(5), group_id: MINE, receipt_path: `${MINE}/grocery-receipts/2026-12-01.jpg` },
        { id: id(6), group_id: THEIRS, receipt_path: null },
      ],
    },
    ref: { id: id(5) },
    key: `cost-documents/${MINE}/grocery-receipts/2026-12-01.jpg`,
    setPath: (t, p) => void (t.grocery_sessions[0].receipt_path = p),
    uploadItem: id(5),
    otherItem: id(6),
    mimeType: "image/jpeg",
  }),
  "recipe-photo": () => ({
    tables: {
      recipes: [
        { id: id(7), group_id: MINE, deleted: false, photo_path: `${MINE}/${id(7)}-ab12.jpg` },
        { id: id(8), group_id: THEIRS, deleted: false, photo_path: null },
      ],
    },
    ref: { id: id(7) },
    key: `recipe-photos/${MINE}/${id(7)}-ab12.jpg`,
    setPath: (t, p) => void (t.recipes[0].photo_path = p),
    uploadItem: id(7),
    otherItem: id(8),
    mimeType: "image/jpeg",
  }),
  "home-photo": () => ({
    tables: {
      apartments: [
        { id: id(10), group_id: MINE, deleted: false },
        { id: id(11), group_id: THEIRS, deleted: false },
      ],
      photos: [{ id: id(12), apartment_id: id(10), storage_path: `${ME}/${id(10)}/front.jpg` }],
    },
    ref: { id: id(12) },
    key: `apartment-photos/${ME}/${id(10)}/front.jpg`,
    setPath: (t, p) => void (t.photos[0].storage_path = p),
    uploadItem: id(10),
    otherItem: id(11),
    mimeType: "image/jpeg",
  }),
  "assistant-photo": () => ({
    tables: {
      assistant_conversations: [
        { id: id(13), group_id: MINE, kind: "household", owner_id: null, deleted: false },
        { id: id(14), group_id: THEIRS, kind: "household", owner_id: null, deleted: false },
      ],
      assistant_messages: [{ id: id(15), group_id: MINE, conversation_id: id(13), photos: [`${MINE}/2026-12-11/${ME}-x.jpg`] }],
    },
    ref: { id: id(15), index: 0 },
    key: `assistant-photos/${MINE}/2026-12-11/${ME}-x.jpg`,
    setPath: (t, p) => void (t.assistant_messages[0].photos = [p]),
    uploadItem: id(13),
    otherItem: id(14),
    mimeType: "image/jpeg",
    privateTo: (t) => Object.assign(t.assistant_conversations[0], { kind: "private", owner_id: HOUSEMATE }),
  }),
};

function setup(kind: FileKindId, user: string, opts: { primaryHas?: boolean; fallbackHas?: boolean } = {}) {
  const c = CASES[kind]();
  const tables: Record<string, Row[]> = { ...c.tables, group_members: members };
  const primary = fakeStore("s3", opts.primaryHas === false ? [] : [c.key]);
  const fallback = fakeStore("supabase", opts.fallbackHas ? [c.key] : []);
  const stores: GateStores = { primary, fallback };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gate = fileGate(fakeAdmin(tables) as any, user, stores);
  return { c, tables, gate, primary, fallback };
}

const KINDS = Object.keys(FILE_KINDS) as FileKindId[];

describe("file gate", () => {
  it("every kind has a case", () => {
    expect(Object.keys(CASES).sort()).toEqual([...KINDS].sort());
  });

  describe.each(KINDS)("%s", (kind) => {
    it("gives a member of the household a link", async () => {
      const { c, gate } = setup(kind, ME);
      expect(await gate.view(kind, c.ref)).toBe(`s3://get/${c.key}`);
      expect(await gate.read(kind, c.ref)).not.toBeNull();
    });

    it("falls back to Supabase for a file not copied yet", async () => {
      const { c, gate } = setup(kind, ME, { primaryHas: false, fallbackHas: true });
      expect(await gate.view(kind, c.ref)).toBe(`supabase://get/${c.key}`);
    });

    it("gives another household nothing: no link, no bytes, no delete", async () => {
      const { c, gate, primary } = setup(kind, STRANGER);
      expect(await gate.view(kind, c.ref)).toBeNull();
      expect(await gate.read(kind, c.ref)).toBeNull();
      expect(await gate.remove(kind, c.ref)).toBe(false);
      expect(primary.keys.has(c.key)).toBe(true);
    });

    it("gives nothing for a missing row or a made-up id", async () => {
      const { gate } = setup(kind, ME);
      expect(await gate.view(kind, { id: id(999) })).toBeNull();
      expect(await gate.view(kind, { id: "../../x" })).toBeNull();
    });

    it.each([
      ["another household's folder", `${THEIRS}/x/y.pdf`],
      ["a climb out of the folder", `${MINE}/../${THEIRS}/y.pdf`],
      ["an encoded climb", `${MINE}/%2e%2e/${THEIRS}/y.pdf`],
      ["a backslash", `${MINE}\\..\\${THEIRS}\\y.pdf`],
      ["a tab", `${MINE}/.\t./y.pdf`],
      ["a leading slash", `/${MINE}/y.pdf`],
    ])("ignores a row whose path points at %s", async (_label, path) => {
      const { c, tables, gate } = setup(kind, ME);
      c.setPath(tables, path);
      expect(await gate.view(kind, c.ref)).toBeNull();
      expect(await gate.remove(kind, c.ref)).toBe(false);
    });

    // Kinds with private files today; HOUP-851 adds documents and receipts.
    it.runIf(!!CASES[kind]().privateTo)("keeps a private file from a housemate", async () => {
      const { c, tables, gate } = setup(kind, ME);
      if (!c.privateTo) return;
      c.privateTo(tables);
      expect(await gate.view(kind, c.ref)).toBeNull();
      const owner = fileGate(fakeAdmin(tables) as never, HOUSEMATE, { primary: fakeStore("s3", [c.key]), fallback: null });
      expect(await owner.view(kind, c.ref)).not.toBeNull();
    });

    it("names an upload path in the person's household folder, never one from the app", async () => {
      const { c, gate } = setup(kind, ME);
      const res = await gate.upload(kind, { groupId: MINE, itemId: c.uploadItem, filename: "../../evil name?.jpg", mimeType: c.mimeType, sizeBytes: 1000 });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.path.startsWith(`${MINE}/${c.uploadItem}/`)).toBe(true);
      expect(res.path).not.toMatch(/\.\.\/|\?| /);
      expect(res.url).toBe(`s3://put/${FILE_KINDS[kind].upload.area}/${res.path}`);
    });

    it("refuses an upload into another household or for its item", async () => {
      const { c, gate } = setup(kind, ME);
      const into = await gate.upload(kind, { groupId: THEIRS, itemId: c.uploadItem, filename: "a.jpg", mimeType: c.mimeType, sizeBytes: 10 });
      expect(into).toMatchObject({ ok: false, status: 404 });
      const forItem = await gate.upload(kind, { groupId: MINE, itemId: c.otherItem, filename: "a.jpg", mimeType: c.mimeType, sizeBytes: 10 });
      expect(forItem).toMatchObject({ ok: false });
    });

    it("refuses a file type the kind doesn't take, and a bad size", async () => {
      const { c, gate } = setup(kind, ME);
      expect(await gate.upload(kind, { groupId: MINE, itemId: c.uploadItem, filename: "a.exe", mimeType: "application/x-msdownload", sizeBytes: 10 })).toMatchObject({ ok: false, status: 400 });
      expect(await gate.upload(kind, { groupId: MINE, itemId: c.uploadItem, filename: "a", mimeType: c.mimeType, sizeBytes: -1 })).toMatchObject({ ok: false, status: 400 });
    });
  });

  it("keeps a private file from a housemate who names it from a row of their own", async () => {
    // HOUSEMATE's private chat photo, and ME's household chat message pointing at it.
    const { c, tables } = setup("assistant-photo", ME);
    CASES["assistant-photo"]().privateTo!(tables);
    tables.assistant_conversations.push({ id: id(20), group_id: MINE, kind: "household", owner_id: null, deleted: false });
    tables.assistant_messages.push({ id: id(21), group_id: MINE, conversation_id: id(20), photos: tables.assistant_messages[0].photos });
    const gate = fileGate(fakeAdmin(tables) as never, ME, { primary: fakeStore("s3", [c.key]), fallback: null });
    expect(await gate.view("assistant-photo", { id: id(21), index: 0 })).toBeNull();
    expect(await gate.remove("assistant-photo", { id: id(21), index: 0 })).toBe(false);
  });

  it("checks rows of every kind that share the file's area", async () => {
    // A cost line's receipt and a document row naming the same file: when the
    // cost line's row is not for this person, the document row can't open it.
    const tables: Record<string, Row[]> = {
      group_members: members,
      documents: [{ id: id(40), group_id: MINE, storage_path: `${MINE}/${id(41)}/r.pdf`, source: "cost", deleted: false }],
      cost_items: [{ id: id(41), group_id: MINE, deleted: false }],
      cost_documents: [{ id: id(42), cost_item_id: id(41), storage_path: `${MINE}/${id(41)}/r.pdf` }],
    };
    const key = `cost-documents/${MINE}/${id(41)}/r.pdf`;
    const gate = () => fileGate(fakeAdmin(tables) as never, ME, { primary: fakeStore("s3", [key]), fallback: null });
    expect(await gate().view("document", { id: id(40) })).not.toBeNull();
    const spy = vi.spyOn(FILE_KINDS["cost-document"], "namedBy").mockResolvedValue([{ groupId: MINE, area: "cost-documents", path: "", visibleTo: () => false }]);
    expect(await gate().view("document", { id: id(40) })).toBeNull();
    spy.mockRestore();
  });

  it("deletes from both stores for a member", async () => {
    const { c, gate, primary, fallback } = setup("document", ME, { fallbackHas: true });
    expect(await gate.remove("document", c.ref)).toBe(true);
    expect(primary.keys.has(c.key)).toBe(false);
    expect(fallback.keys.has(c.key)).toBe(false);
  });
});
