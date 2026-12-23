// The look probe for the web (HOUP-1066), twin of the phone's
// look-probe.screen.test.tsx: both colour tables (core pop-look.ts) are
// swapped for loud test colours, and no CSS the app builds may still hold a
// colour of the real tables. globals.css is checked by look-colours.test.ts.
import { describe, expect, it, vi } from "vitest";
import type { PopLook } from "@homeup/core";

const real = vi.hoisted(() => ({ looks: {} as Record<string, PopLook> }));

vi.mock("../../../../packages/core/src/pop-look", async (original) => {
  const mod = await original<typeof import("@homeup/core")>();
  const { loudCopy } = await import("../../../../packages/core/src/test/probe-look");
  real.looks = mod.POP_LOOKS;
  return { ...mod, POP_LOOKS: loudCopy(mod.POP_LOOKS) };
});
// The named fills (an event's category, a person) and the logo share colours with today's looks, so they go loud too.
vi.mock("../../../../packages/core/src/pop-palette", async (original) => (await import("../../../../packages/core/src/test/probe-look")).loudCopy(await original()));
vi.mock("../../../../packages/core/src/brand-mark", async (original) => (await import("../../../../packages/core/src/test/probe-look")).loudCopy(await original()));

const { POP_PAGES, SECTION_HUES, popPage, popTile, popTints } = await import("@homeup/core");
const { leakedColours } = await import("../../../../packages/core/src/test/probe-look");
const { popCss } = await import("./pop-css");
const { switchThemeCss } = await import("./switch-css");
const { pickerThemeCss } = await import("./picker-css");

type Hue = keyof typeof SECTION_HUES;
const HUES = Object.keys(SECTION_HUES) as Hue[];
/** By day a page and its tiles wear their own hues, whatever the look. */
const DAY_PAGES = HUES.flatMap((hue) => [...Object.values(POP_PAGES[hue]), ...Object.values(popTints(popPage(hue))), ...Object.values(popTile(hue))]);

describe("the CSS built for a look", () => {
  it.each([["pop-day", "day"], ["pop-night", "night"]] as const)("%s holds no colour of the real table", (theme, id) => {
    const css = [popCss(HUES), switchThemeCss(theme), pickerThemeCss(theme)].join("\n");
    expect(css).toContain("--look-ink:");
    expect(leakedColours(real.looks[id], css, DAY_PAGES)).toEqual([]);
  });
});
