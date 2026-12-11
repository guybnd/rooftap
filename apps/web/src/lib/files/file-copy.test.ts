import { describe, expect, it } from "vitest";
// The copy script's logic (HOUP-850, scripts/storage/copy-files.mjs).
import { copyFile, eachLimited, homePhotoPath, isLegacyPdfPath, md5Hex, planListingPdfMoves } from "../../../../../scripts/storage/file-copy-lib.mjs";

// Copies between stores never delete, count only when the MD5 matches, skip
// what is already there, and move older listing PDF pictures into their
// household's folder only when one household names them.

const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";
const U = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function fakeStore(files: Record<string, Buffer> = {}, opts: { corrupt?: boolean } = {}) {
  const data = new Map(Object.entries(files));
  const deletes: string[] = [];
  return {
    data,
    deletes,
    head: async (b: string, p: string) => (data.has(`${b}/${p}`) ? { size: data.get(`${b}/${p}`)!.length } : null),
    get: async (b: string, p: string) => data.get(`${b}/${p}`) ?? null,
    put: async (b: string, p: string, bytes: Buffer) => void data.set(`${b}/${p}`, opts.corrupt ? Buffer.from("x") : bytes),
    md5: async (b: string, p: string) => (data.has(`${b}/${p}`) ? md5Hex(data.get(`${b}/${p}`)!) : null),
    remove: async (keys: string[]) => void deletes.push(...keys),
  };
}

const file = (path: string, bytes: Buffer) => ({ bucket: "documents", path, size: bytes.length, mimeType: "application/pdf" });

describe("copyFile", () => {
  const bytes = Buffer.from("a pdf");

  it("copies, checks the MD5, and leaves the source alone", async () => {
    const from = fakeStore({ "documents/g/d/f.pdf": bytes });
    const to = fakeStore();
    expect(await copyFile(from, to, file("g/d/f.pdf", bytes), { apply: true })).toBe("copied");
    expect(to.data.get("documents/g/d/f.pdf")).toEqual(bytes);
    expect(from.data.size).toBe(1);
    expect(from.deletes).toEqual([]);
  });

  it("only reports on a dry run, and skips a file already there", async () => {
    const from = fakeStore({ "documents/g/d/f.pdf": bytes });
    const to = fakeStore();
    expect(await copyFile(from, to, file("g/d/f.pdf", bytes), { apply: false })).toBe("would-copy");
    expect(to.data.size).toBe(0);
    to.data.set("documents/g/d/f.pdf", bytes);
    expect(await copyFile(from, to, file("g/d/f.pdf", bytes), { apply: true })).toBe("skipped");
  });

  it("never overwrites a different file already at the destination", async () => {
    const from = fakeStore({ "documents/g/d/f.pdf": bytes });
    const other = Buffer.from("other");
    const to = fakeStore({ "documents/g/d/f.pdf": other });
    await expect(copyFile(from, to, file("g/d/f.pdf", bytes), { apply: true })).rejects.toThrow(/differs/);
    expect(to.data.get("documents/g/d/f.pdf")).toEqual(other);
  });

  it("fails when the copy's bytes differ", async () => {
    const from = fakeStore({ "documents/g/d/f.pdf": bytes });
    await expect(copyFile(from, fakeStore({}, { corrupt: true }), file("g/d/f.pdf", bytes), { apply: true })).rejects.toThrow(/verify/);
  });

  it("writes to a new path when asked", async () => {
    const from = fakeStore({ "documents/old.pdf": bytes });
    const to = fakeStore();
    expect(await copyFile(from, to, file("old.pdf", bytes), { apply: true, toPath: "g/new.pdf" })).toBe("copied");
    expect([...to.data.keys()]).toEqual(["documents/g/new.pdf"]);
  });

  it("collects failures without stopping the run", async () => {
    const results = await eachLimited([{ n: 1 }, { n: 2 }, { n: 3 }], 2, async ({ n }: { n: number }) => {
      if (n === 2) throw new Error("boom");
      return "ok";
    });
    expect(results.map((r) => r.outcome).sort()).toEqual(["failed", "ok", "ok"]);
  });
});

describe("listing PDF pictures", () => {
  const signed = (p: string) => `https://x.supabase.co/storage/v1/object/sign/apartment-photos/${p}?token=t`;

  it("reads the path from a row's link or plain path", () => {
    expect(homePhotoPath(signed("pdf-extracts/a.jpg"))).toBe("pdf-extracts/a.jpg");
    expect(homePhotoPath("https://acct.r2.cloudflarestorage.com/b/apartment-photos/pdf-extracts/g/a.jpg?X=1")).toBe("pdf-extracts/g/a.jpg");
    expect(homePhotoPath("https://listing.example/a.jpg")).toBeNull();
    expect(homePhotoPath(`${U}/h/a.jpg`)).toBe(`${U}/h/a.jpg`);
  });

  it("knows the older layouts", () => {
    expect(isLegacyPdfPath("pdf-extracts/a.jpg")).toBe(true);
    expect(isLegacyPdfPath(`${U}/pdf-extracts/a.jpg`)).toBe(true);
    expect(isLegacyPdfPath(`pdf-extracts/${G1}/a.jpg`)).toBe(false);
    expect(isLegacyPdfPath(`${U}/h/a.jpg`)).toBe(false);
  });

  it("moves each into its household's folder, keeping the rows' old values", () => {
    const { moves, skipped } = planListingPdfMoves([
      { id: "p1", storage_path: signed("pdf-extracts/a.jpg"), group_id: G1 },
      { id: "p2", storage_path: "pdf-extracts/a.jpg", group_id: G1 },
      { id: "p3", storage_path: `${U}/pdf-extracts/b.jpg`, group_id: G2 },
      { id: "p4", storage_path: `pdf-extracts/${G1}/c.jpg`, group_id: G1 },
      { id: "p5", storage_path: "https://listing.example/d.jpg", group_id: G1 },
    ]);
    expect(skipped).toEqual([]);
    expect(moves).toEqual([
      // The link's token is dropped from the kept old value.
      { from: "pdf-extracts/a.jpg", to: `pdf-extracts/${G1}/a.jpg`, rows: [{ id: "p1", old: signed("pdf-extracts/a.jpg").split("?")[0] }, { id: "p2", old: "pdf-extracts/a.jpg" }] },
      { from: `${U}/pdf-extracts/b.jpg`, to: `pdf-extracts/${G2}/b.jpg`, rows: [{ id: "p3", old: `${U}/pdf-extracts/b.jpg` }] },
    ]);
  });

  it("leaves alone a picture that two households name, or one whose home has no household", () => {
    const { moves, skipped } = planListingPdfMoves([
      { id: "p1", storage_path: "pdf-extracts/a.jpg", group_id: G1 },
      { id: "p2", storage_path: "pdf-extracts/a.jpg", group_id: G2 },
      { id: "p3", storage_path: "pdf-extracts/b.jpg", group_id: null },
    ]);
    expect(moves).toEqual([]);
    expect(skipped.map((s: { path: string }) => s.path)).toEqual(["pdf-extracts/a.jpg", "pdf-extracts/b.jpg"]);
  });

  it("skips a second picture that would land on the same new path", () => {
    const { moves, skipped } = planListingPdfMoves([
      { id: "p1", storage_path: "pdf-extracts/a.jpg", group_id: G1 },
      { id: "p2", storage_path: `${U}/pdf-extracts/a.jpg`, group_id: G1 },
    ]);
    expect(moves).toHaveLength(1);
    expect(skipped[0].reason).toMatch(/another picture/);
  });

  it("reads a broken link as no path", () => {
    expect(homePhotoPath("https://x.supabase.co/storage/v1/object/sign/apartment-photos/pdf-extracts/%E0%A4%A.jpg")).toBeNull();
  });
});
