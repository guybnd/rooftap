import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DESKTOP_SCENES, LOOKS } from "../../../scripts/landing-looks.mjs";
import { CHAIN_STORIES, TOGETHER_STORIES, STORIES } from "./stories";
import { MAP_LINKS } from "./module-map-data";
import { SCREEN_IDS, screenSrc, desktopScreenSrc, DESKTOP_SCREEN_IDS } from "./screens";
import { marksFor } from "./screen-marks";
import { SITE_LOOK_DATA, SITE_LOOKS } from "./site-look";

const pub = join(__dirname, "../../../public");

/** Every mark a story or the map rings, as scene/mark. */
function usedMarks(): string[] {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (typeof o.scene === "string" && typeof o.mark === "string") out.add(`${o.scene}/${o.mark}`);
    // A spot that rings the whole row reads the row the shoot measured.
    const r = o.rect as Record<string, unknown> | undefined;
    if (o.row === true && typeof r?.scene === "string" && typeof r?.mark === "string") out.add(`${r.scene}/${r.mark}@row`);
    for (const x of Object.values(o)) walk(x);
  };
  walk(STORIES);
  walk(CHAIN_STORIES);
  walk(TOGETHER_STORIES);
  for (const l of MAP_LINKS) for (const s of l.shots ?? []) out.add(`${s.scene}/${s.mark}`);
  return [...out].sort();
}

/** Rings placed by hand ([x, y, w, h]) on a shot screen: they miss in one look or the other. */
function handRings(): string[] {
  const out: string[] = [];
  for (const story of [...STORIES, ...CHAIN_STORIES, ...TOGETHER_STORIES]) {
    const visit = (v: unknown, path: string) => {
      if (!v || typeof v !== "object") return;
      const o = v as Record<string, unknown>;
      if (typeof o.on === "string" && Array.isArray(o.rect)) out.push(`${story.id}${path}`);
      for (const [k, x] of Object.entries(o)) visit(x, `${path}.${k}`);
    };
    visit(story.steps, "");
  }
  return out;
}

describe("site looks", () => {
  it("every ring on a phone is a measured mark, never a hand-placed box", () => {
    expect(handRings()).toEqual([]);
  });

  it("the screens script shoots into the folders the site reads", () => {
    for (const look of SITE_LOOKS) {
      const { screens, demoTheme, marksFile } = SITE_LOOK_DATA[look];
      expect([look, LOOKS[look]]).toEqual([look, { screens, demoTheme, marksFile }]);
    }
    expect(Object.keys(LOOKS).sort()).toEqual([...SITE_LOOKS].sort());
    expect([...DESKTOP_SCENES]).toEqual([...DESKTOP_SCREEN_IDS]);
  });

  it.each(SITE_LOOKS)("%s has every phone and desktop screen", (look) => {
    const missing = [...SCREEN_IDS.map((id) => screenSrc(id, look)), ...DESKTOP_SCREEN_IDS.map((id) => desktopScreenSrc(id, look))].filter((src) => !existsSync(join(pub, src)));
    expect(missing).toEqual([]);
  });

  it("every look measured the same marks as Pop", () => {
    const keys = (look: (typeof SITE_LOOKS)[number]) => Object.entries(marksFor(look)).flatMap(([scene, m]) => Object.keys(m).map((k) => `${scene}/${k}`)).sort();
    for (const look of SITE_LOOKS) expect([look, keys(look)]).toEqual([look, keys("pop")]);
  });

  // A mark measured off the shot (above it, below it, or squashed by a
  // scroller) rings empty screen: re-frame the scene (a scrollTo action).
  it.each(SITE_LOOKS)("%s rings only what is on the shot", (look) => {
    const marks = marksFor(look);
    const off = usedMarks().filter((k) => {
      const [scene, mark] = k.split("/");
      const r = marks[scene]?.[mark];
      if (!r) return false;
      const [x, y, w, h] = r;
      return x < 0 || y < 0 || w < 6 || h < 6 || x + w > 390 || y + h > 844;
    });
    expect(off).toEqual([]);
  });

  it.each(SITE_LOOKS)("%s has every mark the stories and the map ring", (look) => {
    const marks = marksFor(look);
    expect(usedMarks().filter((k) => { const [scene, mark] = k.split("/"); return !marks[scene]?.[mark]; })).toEqual([]);
  });
});
