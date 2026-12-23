import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const { stored } = vi.hoisted(() => ({ stored: new Set<string>() }));
vi.mock("@/lib/files/server-files", () => ({
  serverFiles: () => ({
    list: async (area: string, folder: string) => [...stored].filter((k) => k.startsWith(`${area}/${folder}/`)).map((k) => k.slice(area.length + 1)),
    remove: async (area: string, paths: string[]) => paths.forEach((p) => stored.delete(`${area}/${p}`)),
  }),
}));

import { sweepOldPhotos } from "@/lib/assistant/photos";
import { householdOfPath, isHouseholdFile, movedInto } from "./moved";

const HOME = "11111111-1111-4111-8111-111111111111";
const OLD = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";

type Move = { path: string; group_id: string | null };

function fakeAdmin(moves: Move[], error: { code: string; message: string } | null = null) {
  let asked = 0;
  const admin = {
    from: () => {
      asked++;
      let rows = [...moves].sort((a, b) => (a.path < b.path ? -1 : 1));
      const q = {
        select: () => q,
        like: (_: string, pattern: string) => ((rows = rows.filter((r) => r.path.startsWith(pattern.slice(0, -1)))), q),
        in: (_: string, ids: string[]) => ((rows = rows.filter((r) => ids.includes(String(r.group_id)))), q),
        order: () => q,
        range: async (from: number, to: number) => ({ data: error ? null : rows.slice(from, to + 1), error }),
      };
      return q;
    },
  };
  return { admin: admin as unknown as SupabaseClient, asked: () => asked };
}

describe("which household a file belongs to", () => {
  it("is the one in its path, unless the file or its folder moved", async () => {
    const { admin } = fakeAdmin([
      { path: OLD, group_id: HOME },
      { path: `${OLD}/doc/mine.pdf`, group_id: OTHER },
    ]);
    expect(await householdOfPath(admin, `${HOME}/doc/a.pdf`)).toBe(HOME);
    expect(await householdOfPath(admin, `${OLD}/doc/a.pdf`)).toBe(HOME);
    expect(await householdOfPath(admin, `${OLD}/doc/mine.pdf`)).toBe(OTHER);
    expect(await householdOfPath(admin, `pdf-extracts/${OLD}/1.jpg`)).toBe(HOME);
    expect(await isHouseholdFile(admin, `${OLD}/doc/a.pdf`, OLD)).toBe(false);
  });

  it("is nobody once the household it moved to is deleted, never the one it came from", async () => {
    const { admin } = fakeAdmin([
      { path: `${OTHER}/doc/mine.pdf`, group_id: null },
      { path: OLD, group_id: null },
    ]);
    expect(await householdOfPath(admin, `${OTHER}/doc/mine.pdf`)).toBeNull();
    expect(await isHouseholdFile(admin, `${OTHER}/doc/mine.pdf`, OTHER)).toBe(false);
    expect(await householdOfPath(admin, `${OLD}/doc/a.pdf`)).toBeNull();
    expect(await householdOfPath(admin, `${OTHER}/doc/ours.pdf`)).toBe(OTHER);
  });

  it("is nobody for a path that could climb out", async () => {
    const { admin, asked } = fakeAdmin([{ path: OLD, group_id: HOME }]);
    for (const bad of [null, OLD, `/${OLD}/a.pdf`, `${OLD}/../${OTHER}/a.pdf`, `${OLD}/%2e%2e/a.pdf`, "covers/a.jpg"]) {
      expect(await householdOfPath(admin, bad)).toBeNull();
    }
    expect(asked()).toBe(0);
  });

  it("reads a folder's moves once, however many files are asked about", async () => {
    const { admin, asked } = fakeAdmin([{ path: OLD, group_id: HOME }]);
    await Promise.all(Array.from({ length: 50 }, (_, i) => householdOfPath(admin, `${OLD}/doc/${i}.pdf`)));
    expect(asked()).toBe(1);
  });

  it("finds a file past the first page of moves", async () => {
    const moves = Array.from({ length: 1500 }, (_, i) => ({ path: `${OLD}/doc/${String(i).padStart(5, "0")}.pdf`, group_id: HOME }));
    const { admin } = fakeAdmin(moves);
    expect(await householdOfPath(admin, `${OLD}/doc/01400.pdf`)).toBe(HOME);
  });

  it("trusts the path on a database with no such table, and stops on any other error", async () => {
    expect(await householdOfPath(fakeAdmin([], { code: "PGRST205", message: "no table" }).admin, `${OLD}/a.pdf`)).toBe(OLD);
    await expect(householdOfPath(fakeAdmin([], { code: "500", message: "down" }).admin, `${OLD}/a.pdf`)).rejects.toThrow("down");
  });

  it("lists what was brought into a household", async () => {
    const { admin } = fakeAdmin([
      { path: OLD, group_id: HOME },
      { path: `${OTHER}/doc/mine.pdf`, group_id: HOME },
      { path: `${HOME}/doc/gone.pdf`, group_id: OTHER },
    ]);
    expect(await movedInto(admin, [HOME])).toEqual({ folders: [OLD], files: [`${OTHER}/doc/mine.pdf`] });
  });
});

describe("the chat photo sweep", () => {
  it("clears old photos a member brought, and leaves the ones someone took away", async () => {
    stored.clear();
    const photo = (group: string, day: string) => `assistant-photos/${group}/${day}/u-1.jpg`;
    const all = [photo(HOME, "2026-01-01"), photo(OLD, "2026-01-01"), photo(OLD, "2026-12-20"), photo(OTHER, "2026-01-01"), photo(HOME, "2026-01-02")];
    all.forEach((k) => stored.add(k));
    const { admin } = fakeAdmin([
      { path: OLD, group_id: HOME },
      { path: `${HOME}/2026-01-02/u-1.jpg`, group_id: OTHER },
    ]);
    expect(await sweepOldPhotos(admin, HOME, 7, new Date("2026-12-23T00:00:00Z"))).toBe(2);
    expect([...stored].sort()).toEqual([all[2], all[3], all[4]].sort());
  });
});
