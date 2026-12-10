// Doodles down the whole front page (Guy's pick B, Dec 10). The mock put one
// doodle every 650 px of a section, sides alternating from section to
// section, and a pair on the story stage. These pin the mock's rules and
// that every section below the hero carries its doodles.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { doodleAt, doodleCount, DOODLE_EVERY } from "./doodles";

describe("page doodles", () => {
  it("one doodle per 650 px, at least one", () => {
    expect(DOODLE_EVERY).toBe(650);
    expect(doodleCount(0)).toBe(1);
    expect(doodleCount(900)).toBe(1);
    expect(doodleCount(1000)).toBe(2);
    expect(doodleCount(2000)).toBe(3);
  });

  it("sides alternate down a section and between neighbours", () => {
    expect([0, 1, 2].map((k) => doodleAt(0, k).side)).toEqual(["left", "right", "left"]);
    expect(doodleAt(3, 0).side).toBe("right");
    expect(doodleAt(4, 0).shape).toBe(0);
  });

  it("every front page section below the hero has its doodles", () => {
    const page = readFileSync(join(__dirname, "landing-page.tsx"), "utf8");
    const sections = [...page.matchAll(/<section id="(\w+)"[^>]*>\s*(<MarginDoodles[^>]*>)?/g)].map((m) => [m[1], Boolean(m[2])]);
    expect(sections.filter(([id]) => id !== "top")).toEqual(sections.filter(([id]) => id !== "top").map(([id]) => [id, true]));
    expect(page).toMatch(/<StoryPlayer stories=\{CHAIN_STORIES\}[^>]*\bdoodles\b/);
    expect(page).toMatch(/<AndroidBeta[^>]*doodles=\{\d+\}/);
  });
});
