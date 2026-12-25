import { describe, expect, it, vi } from "vitest";

// The file gate's proof (HOUP-848): for every kind of hosted file, a member
// of another household gets nothing, a private file is only for its person,
// a path a member wrote into a row can't reach outside the household, and an
// upload can only land in the person's own household folder. A new kind in
// FILE_KINDS fails "every kind has a case" until it gets one here.

vi.mock("@/lib/document-files", () => ({ documentUploadRefusal: async () => null }));

import { BROWSER_BLOCKED_ERROR, browserMayUpload, fileGate, webOrigin, type GateStores } from "./gate";
import { FILE_KINDS, type FileKindId, type FileRef } from "./kinds";
import type { FileStore } from "./store";

const MINE = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";
const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const HOUSEMATE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STRANGER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row = Record<string, unknown>;

/** Postgres LIKE: % and _ are wildcards, a backslash escapes. */
function likeRegex(pattern: string): RegExp {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") out += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%") out += ".*";
    else if (c === "_") out += ".";
    else out += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`, "s");
}

function fakeAdmin(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: [string, unknown][] = [];
      const matches = (r: Row, c: string, v: unknown) => {
        if (v && typeof v === "object" && "contains" in v) return (v.contains as unknown[]).every((x) => ((r[c] as unknown[]) ?? []).includes(x));
        if (v && typeof v === "object" && "in" in v) return (v.in as unknown[]).includes(r[c]);
        if (v && typeof v === "object" && "like" in v) return typeof r[c] === "string" && likeRegex(v.like as string).test(r[c] as string);
        return r[c] === v;
      };
      const run = () => (tables[table] ?? []).filter((r) => filters.every(([c, v]) => matches(r, c, v)));
      const q = {
        select: () => q,
        eq: (col: string, val: unknown) => {
          filters.push([col, val]);
          return q;
        },
        contains: (col: string, vals: unknown[]) => (filters.push([col, { contains: vals }]), q),
        in: (col: string, vals: unknown[]) => (filters.push([col, { in: vals }]), q),
        like: (col: string, pattern: string) => (filters.push([col, { like: pattern }]), q),
        not: () => q,
        order: () => q,
        limit: () => q,
        range: () => q,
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
    size: async (key) => (set.has(key) ? 1 : null),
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
    privateTo: (t) => Object.assign(t.documents[0], { private: true, uploaded_by: HOUSEMATE }),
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
    privateTo: (t) => Object.assign(t.cost_documents[0], { private: true, uploaded_by: HOUSEMATE }),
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

    // Kinds with private files: documents and receipts (HOUP-851), Assistant photos.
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

  // HOUP-1051: the bucket's CORS rules let only localhost PUT, so a browser on
  // the real site got "Failed to fetch" with no word on why.
  it("refuses a browser upload the file store's CORS rules would block, with words for the person", async () => {
    const { c, tables } = setup("document", ME);
    const primary = { ...fakeStore("s3", []), allowsBrowserUploads: vi.fn(async (origin: string) => origin === "http://localhost:3000") };
    const gate = fileGate(fakeAdmin(tables) as never, ME, { primary, fallback: null });
    const req = { groupId: MINE, itemId: c.uploadItem, filename: "a.pdf", mimeType: c.mimeType, sizeBytes: 10 };
    expect(await gate.upload("document", { ...req, origin: "https://app.example" })).toEqual({ ok: false, status: 400, error: BROWSER_BLOCKED_ERROR });
    expect(await gate.upload("document", { ...req, origin: "http://localhost:3000" })).toMatchObject({ ok: true });
    // Native apps send no Origin and never hit CORS.
    expect(await gate.upload("document", req)).toMatchObject({ ok: true });
    // Asked once per origin, not on every upload.
    await gate.upload("document", { ...req, origin: "https://app.example" });
    expect(primary.allowsBrowserUploads).toHaveBeenCalledTimes(2);
  });

  it("lets uploads through when the CORS check fails, and asks again a minute later", async () => {
    const store = { ...fakeStore("s3", []), allowsBrowserUploads: vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(false) };
    const t = 1_000_000;
    expect(await browserMayUpload(store, "https://app.example", t)).toBe(true);
    expect(await browserMayUpload(store, "https://app.example", t + 30_000)).toBe(true);
    expect(store.allowsBrowserUploads).toHaveBeenCalledTimes(1);
    expect(await browserMayUpload(store, "https://app.example", t + 61_000)).toBe(false);
    // A store with no CORS rules to check (Supabase) always allows.
    expect(await browserMayUpload(fakeStore("supabase", []), "https://app.example")).toBe(true);
  });

  it("asks again a few minutes after a refusal, so a fixed bucket rule works without a redeploy", async () => {
    const store = { ...fakeStore("s3", []), allowsBrowserUploads: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true) };
    const t = 2_000_000;
    expect(await browserMayUpload(store, "https://app.example", t)).toBe(false);
    expect(await browserMayUpload(store, "https://app.example", t + 60_000)).toBe(false);
    expect(await browserMayUpload(store, "https://app.example", t + 6 * 60_000)).toBe(true);
  });

  it("holds a yes for an hour", async () => {
    const store = { ...fakeStore("s3", []), allowsBrowserUploads: vi.fn().mockResolvedValue(true) };
    const t = 3_000_000;
    await browserMayUpload(store, "https://app.example", t);
    await browserMayUpload(store, "https://app.example", t + 59 * 60_000);
    expect(store.allowsBrowserUploads).toHaveBeenCalledTimes(1);
    await browserMayUpload(store, "https://app.example", t + 61 * 60_000);
    expect(store.allowsBrowserUploads).toHaveBeenCalledTimes(2);
  });

  it("never asks the store about an Origin that isn't a web origin", async () => {
    const { c, tables } = setup("document", ME);
    const primary = { ...fakeStore("s3", []), allowsBrowserUploads: vi.fn(async () => false) };
    const gate = fileGate(fakeAdmin(tables) as never, ME, { primary, fallback: null });
    const res = await gate.upload("document", { groupId: MINE, itemId: c.uploadItem, filename: "a.pdf", mimeType: c.mimeType, sizeBytes: 10, origin: "null" });
    expect(res).toMatchObject({ ok: true });
    expect(primary.allowsBrowserUploads).not.toHaveBeenCalled();
  });

  it("checks only a real web origin from the Origin header", () => {
    expect(webOrigin("https://homeup.vercel.app")).toBe("https://homeup.vercel.app");
    expect(webOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    for (const junk of [undefined, "", "null", "https://homeup.vercel.app/", "https://a.b/path", "file://x", "not a url"]) expect(webOrigin(junk)).toBeNull();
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

  it("keeps a Just me document from a housemate who opens it through its shared receipt twin", async () => {
    // HOUP-851: web's cost card wrote a cost_documents row and a documents row
    // for one upload. The document is HOUSEMATE's Just me file; the old
    // receipt row is still shared. ME must not open it through either.
    const path = `${MINE}/${id(2)}/bill.pdf`;
    const tables: Record<string, Row[]> = {
      group_members: members,
      cost_items: [{ id: id(2), group_id: MINE, deleted: false }],
      cost_documents: [{ id: id(4), cost_item_id: id(2), storage_path: path, private: false, uploaded_by: HOUSEMATE }],
      documents: [{ id: id(1), group_id: MINE, storage_path: path, source: "cost", deleted: false, uploaded_by: HOUSEMATE, private: true }],
    };
    const stores = { primary: fakeStore("s3", [`cost-documents/${path}`]), fallback: null };
    const gate = fileGate(fakeAdmin(tables) as never, ME, stores);
    expect(await gate.view("cost-document", { id: id(4) })).toBeNull();
    expect(await gate.view("document", { id: id(1) })).toBeNull();
    const owner = fileGate(fakeAdmin(tables) as never, HOUSEMATE, stores);
    expect(await owner.view("cost-document", { id: id(4) })).not.toBeNull();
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

  // Someone who joins another household brings their files, and a file stays
  // at the path it was uploaded to: household_files_moved says whose it is now.
  describe("after its owner changed household", () => {
    const OLD = "33333333-3333-4333-8333-333333333333";
    const move = (path: string, extra: Record<string, unknown> = {}): Record<string, Row[]> => ({
      group_members: members,
      documents: [{ id: id(50), group_id: MINE, storage_path: path, source: "upload", deleted: false, uploaded_by: ME, ...extra }],
    });
    const gateFor = (tables: Record<string, Row[]>, user: string, path: string) =>
      fileGate(fakeAdmin(tables) as never, user, { primary: fakeStore("s3", [`documents/${path}`]), fallback: null });

    it("opens a file from the old household's folder for the new household only", async () => {
      const path = `${OLD}/${id(50)}/lease.pdf`;
      const tables: Record<string, Row[]> = { ...move(path), household_files_moved: [{ path: OLD, group_id: MINE }] };
      for (const user of [ME, HOUSEMATE]) {
        expect(await gateFor(tables, user, path).view("document", { id: id(50) })).toBe(`s3://get/documents/${path}`);
        expect((await gateFor(tables, user, path).viewPaths("documents", [path])).size).toBe(1);
      }
      expect(await gateFor(tables, STRANGER, path).view("document", { id: id(50) })).toBeNull();
      expect((await gateFor(tables, STRANGER, path).viewPaths("documents", [path])).size).toBe(0);
      expect(await gateFor(tables, ME, path).removePath("documents", path)).toBe(true);
    });

    it("keeps one Just me file with its owner, and the rest of that folder with the old household", async () => {
      const mine = `${THEIRS}/${id(50)}/passport.pdf`;
      const theirs = `${THEIRS}/${id(51)}/bill.pdf`;
      const tables: Record<string, Row[]> = { ...move(mine, { private: true }), household_files_moved: [{ path: mine, group_id: MINE }] };
      expect(await gateFor(tables, ME, mine).view("document", { id: id(50) })).not.toBeNull();
      expect(await gateFor(tables, HOUSEMATE, mine).view("document", { id: id(50) })).toBeNull();
      // The old household can't reach it, not even from a row of its own.
      tables.documents.push({ id: id(52), group_id: THEIRS, storage_path: mine, source: "upload", deleted: false, uploaded_by: STRANGER });
      expect(await gateFor(tables, STRANGER, mine).view("document", { id: id(52) })).toBeNull();
      // And the mover can't reach what stayed.
      tables.documents.push({ id: id(53), group_id: MINE, storage_path: theirs, source: "upload", deleted: false, uploaded_by: ME });
      expect(await gateFor(tables, ME, theirs).view("document", { id: id(53) })).toBeNull();
    });
  });

  describe("by bucket and path (the apps' lists)", () => {
    const PDF = "pdf-extracts/99999999-9999-4999-8999-999999999999.jpg";
    const signed = (path: string) => `https://x.supabase.co/storage/v1/object/sign/apartment-photos/${path}?token=t`;
    const homes = () => ({
      group_members: members,
      apartments: [
        { id: id(10), group_id: MINE, deleted: false },
        { id: id(11), group_id: THEIRS, deleted: false },
      ],
      photos: [{ id: id(12), apartment_id: id(10), storage_path: signed(PDF) }] as Row[],
    });
    const gateFor = (tables: Record<string, Row[]>, user: string, keys: string[]) =>
      fileGate(fakeAdmin(tables) as never, user, { primary: fakeStore("s3", keys), fallback: null });

    it("opens an older listing PDF picture for its household, found through the row's link", async () => {
      const key = `apartment-photos/${PDF}`;
      expect((await gateFor(homes(), ME, [key]).viewPaths("apartment-photos", [PDF])).get(PDF)).toBe(`s3://get/${key}`);
      expect(await gateFor(homes(), ME, [key]).view("home-photo", { id: id(12) })).toBe(`s3://get/${key}`);
      expect((await gateFor(homes(), STRANGER, [key]).viewPaths("apartment-photos", [PDF])).size).toBe(0);
    });

    it("refuses a listing PDF picture that rows of two households name", async () => {
      const tables = homes();
      tables.photos.push({ id: id(13), apartment_id: id(11), storage_path: signed(PDF) });
      expect((await gateFor(tables, ME, [`apartment-photos/${PDF}`]).viewPaths("apartment-photos", [PDF])).size).toBe(0);
    });

    it("won't open or delete an older listing PDF picture of another household through a row pointed at it", async () => {
      // THEIRS has the picture; a member of MINE points a photo row of their own home at it.
      const tables = homes();
      tables.photos = [
        { id: id(12), apartment_id: id(11), storage_path: signed(PDF) },
        { id: id(13), apartment_id: id(10), storage_path: PDF },
      ];
      const store = fakeStore("s3", [`apartment-photos/${PDF}`]);
      const gate = fileGate(fakeAdmin(tables) as never, ME, { primary: store, fallback: null });
      expect(await gate.view("home-photo", { id: id(13) })).toBeNull();
      expect(await gate.remove("home-photo", { id: id(13) })).toBe(false);
      expect(store.keys.size).toBe(1);
    });

    it("takes a newer listing PDF picture's household from its folder", async () => {
      const path = `pdf-extracts/${MINE}/x.jpg`;
      const tables = homes();
      tables.photos[0].storage_path = signed(path);
      const key = `apartment-photos/${path}`;
      expect((await gateFor(tables, ME, [key]).viewPaths("apartment-photos", [path])).get(path)).toBe(`s3://get/${key}`);
      expect((await gateFor(tables, STRANGER, [key]).viewPaths("apartment-photos", [path])).size).toBe(0);
    });

    it("never opens a path that no row names", async () => {
      const path = `${MINE}/${id(50)}/leftover.pdf`;
      expect((await gateFor({ group_members: members, documents: [] }, ME, [`documents/${path}`]).viewPaths("documents", [path])).size).toBe(0);
    });

    it("lets a member delete a leftover upload in their folder, and nobody else", async () => {
      const path = `${MINE}/${id(50)}/leftover.pdf`;
      const tables = { group_members: members, documents: [] };
      const theirs = fakeStore("s3", [`documents/${path}`]);
      expect(await fileGate(fakeAdmin(tables) as never, STRANGER, { primary: theirs, fallback: null }).removePath("documents", path)).toBe(false);
      expect(theirs.keys.size).toBe(1);
      expect(await fileGate(fakeAdmin(tables) as never, ME, { primary: theirs, fallback: null }).removePath("documents", path)).toBe(true);
      expect(theirs.keys.size).toBe(0);
    });

    it("lets a member delete a recipe's old picture that no row names any more, only in their household", async () => {
      const path = `${MINE}/${id(60)}/old.jpg`;
      const tables = { group_members: members, recipes: [{ id: id(60), group_id: MINE, photo_path: `${MINE}/${id(60)}/new.jpg`, deleted: false }] };
      const store = fakeStore("s3", [`recipe-photos/${path}`]);
      expect(await fileGate(fakeAdmin(tables) as never, STRANGER, { primary: store, fallback: null }).removePath("recipe-photos", path)).toBe(false);
      expect(await fileGate(fakeAdmin(tables) as never, ME, { primary: store, fallback: null }).removePath("recipe-photos", `${MINE}/${id(61)}/x.jpg`)).toBe(false);
      expect(await fileGate(fakeAdmin(tables) as never, ME, { primary: store, fallback: null }).removePath("recipe-photos", path)).toBe(true);
      expect(store.keys.size).toBe(0);
    });

    it("lets a member delete the file of a document a housemate added, once its row is deleted, but not a Just me one", async () => {
      const path = `${MINE}/${id(1)}/lease.pdf`;
      const row = { id: id(1), group_id: MINE, storage_path: path, source: "capture", deleted: true, uploaded_by: HOUSEMATE, private: false };
      const store = fakeStore("s3", [`documents/${path}`]);
      const remove = (user: string, over: Row) =>
        fileGate(fakeAdmin({ group_members: members, documents: [{ ...row, ...over }] }) as never, user, { primary: store, fallback: null }).removePath("documents", path);
      expect(await remove(ME, { private: true })).toBe(false);
      expect(await remove(STRANGER, {})).toBe(false);
      expect(store.keys.size).toBe(1);
      expect(await remove(ME, {})).toBe(true);
      expect(store.keys.size).toBe(0);
    });

    it.each([
      ["cost-documents", "cost_items"],
      ["cost-documents", "grocery_sessions"],
      ["apartment-photos", "apartments"],
    ])("lets a member delete a file in %s of their own %s row once the row that named it is gone", async (area, table) => {
      const path = `${MINE}/${id(2)}/file.pdf`;
      const tables = { group_members: members, [table]: [{ id: id(2), group_id: MINE, deleted: false }] };
      const store = fakeStore("s3", [`${area}/${path}`]);
      const gate = (user: string) => fileGate(fakeAdmin(tables) as never, user, { primary: store, fallback: null });
      expect(await gate(STRANGER).removePath(area, path)).toBe(false);
      expect(await gate(ME).removePath(area, `${MINE}/${id(3)}/x.pdf`)).toBe(false);
      expect(store.keys.size).toBe(1);
      expect(await gate(ME).removePath(area, path)).toBe(true);
      expect(store.keys.size).toBe(0);
    });

    // The row goes before its file, so the file has to be recognised with no row left to name it.
    it.each([
      ["a receipt sent straight to storage", "cost-documents", `${MINE}/grocery-receipts/2026-12-20-1766200000000.jpg`],
      ["a home photo in its uploader's folder", "apartment-photos", `${HOUSEMATE}/${id(2)}/1766200000000-front.jpg`],
    ])("lets a member delete %s once no row names it, and nobody else", async (_what, area, path) => {
      const store = fakeStore("s3", [`${area}/${path}`]);
      const remove = (user: string, over: Record<string, Row[]> = {}, at = path) =>
        fileGate(fakeAdmin({ group_members: members, apartments: [{ id: id(2), group_id: MINE, deleted: false }], ...over }) as never, user, { primary: store, fallback: null }).removePath(area, at);
      expect(await remove(STRANGER)).toBe(false);
      // Not a file these uploads make, or of a home that isn't there.
      expect(await remove(ME, {}, `${MINE}/grocery-receipts/bill.pdf`)).toBe(false);
      expect(await remove(ME, {}, `${HOUSEMATE}/${id(3)}/front.jpg`)).toBe(false);
      // A Just me row still names it.
      const named = { id: id(30), group_id: MINE, storage_path: path, source: "cost", deleted: true, private: true, uploaded_by: HOUSEMATE };
      if (area === "cost-documents") expect(await remove(ME, { documents: [named] })).toBe(false);
      expect(store.keys.size).toBe(1);
      expect(await remove(ME)).toBe(true);
      expect(store.keys.size).toBe(0);
    });

    it("refuses a path with a parent step", async () => {
      expect((await gateFor(homes(), ME, []).viewPaths("documents", [`${MINE}/../${THEIRS}/x.pdf`])).size).toBe(0);
    });
  });
});
