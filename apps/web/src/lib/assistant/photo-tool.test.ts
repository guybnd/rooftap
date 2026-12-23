import { describe, expect, it, vi } from "vitest";

const download = vi.hoisted(() => vi.fn(async (_path: string) => ({ data: new Blob(["jpg"]), error: null })));
vi.mock("./photos", () => ({ photoBytes: async (_a: unknown, path: string) => (await download(path)).data }));

import { photoTool } from "./photo-tool";

const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";
const U = "33333333-3333-4333-8333-333333333333";

// No file changed household.
const admin = { from: () => ({ select: () => ({ like: () => ({ order: () => ({ range: async () => ({ data: [], error: null }) }) }) }) }) };

describe("file_photo", () => {
  it("never reads a photo outside this household's folder", async () => {
    const tool = photoTool(admin as never, U, G1, "full" as never)!;
    for (const photo of [`${G2}/2026-12-10/${U}-a.jpg`, `${G1}/%2e%2e/${G2}/2026-12-10/${U}-a.jpg`, `${G1}/.\t./${G2}/x.jpg`]) {
      const res = (await tool.run({ photo, title: "Receipt", doc_type: "receipt" })) as { isError?: boolean };
      expect(res.isError).toBe(true);
    }
    expect(download).not.toHaveBeenCalled();
  });
});
