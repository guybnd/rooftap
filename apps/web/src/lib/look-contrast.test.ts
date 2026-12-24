// Words on what is behind them. Two things went wrong here before. A rule gave
// something a bright fill at night and set only its own letter colour, so a
// child with a text class stayed white, cyan or lemon on it. And a hint or a
// label wore a faded copy of a colour that only just reads at full strength.
// Every pair is worked out from the tokens, so a new theme is covered too.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POP_LOOKS, SECTION_HUES, THEME_IDS, THEME_TOKENS, oklchToHex, themeKit, type SectionHue } from "@homeup/core";
import { popCss } from "./pop-css";

const SRC = path.join(__dirname, "..");
const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Text on its fill, and the lower bar for icons and large text. */
const TEXT = 4.5;
const SHAPE = 3;

const hex = (colour: string) => (colour.startsWith("#") ? colour : oklchToHex(colour));
const channels = (colour: string) => [1, 3, 5].map((i) => parseInt(hex(colour).slice(i, i + 2), 16) / 255);
function luminance(colour: string): number {
  const [r, g, b] = channels(colour).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Splits a selector list at its top level commas, and each `:is(a, b)` start into its own entries. */
function alternatives(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= selector.length; i++) {
    const c = selector[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (i === selector.length || (c === "," && depth === 0)) {
      parts.push(selector.slice(start, i).trim());
      start = i + 1;
    }
  }
  return parts.flatMap((part) => {
    const list = part.match(/^\[data-look(?:="dark")?\] :is\((.*)\)$/)?.[1];
    return list ? alternatives(list) : [part.replace(/^\[data-look(?:="dark")?\] /, "")];
  });
}
const RULES = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim().replace(/\s+/g, " "), body: m[2] }));
const rulesFor = (selector: string) => RULES.filter((r) => r.selector === selector);

/** What a child of a bright block may be lettered in. */
const TEXT_ROLES = ["--foreground", "--card-foreground", "--muted-foreground", "--pop-link-text", "--pop-danger-text", "--pop-warn-text", "--pop-ok-text"];
/** The small picture after a row's title. Unset, it is the page's own bright colour, which only a panel may show it in. */
const PICTURE = "--pop-kw-in";

const HUES = Object.keys(SECTION_HUES) as SectionHue[];
const LOOKS = THEME_IDS.flatMap((id) => {
  const { look } = themeKit(id);
  return look ? [{ id, look }] : [];
});
const NIGHTS = LOOKS.filter(({ look }) => look.dark);

describe("every theme", () => {
  it.each(THEME_IDS)("%s: the quiet text colour reads on every surface it is written on", (id) => {
    const { colors } = THEME_TOKENS[id];
    for (const surface of ["background", "card", "popover", "input"] as const) {
      expect(contrast(colors["muted-foreground"], colors[surface]), `muted-foreground on ${surface}`).toBeGreaterThanOrEqual(TEXT);
    }
  });

  it("writes a field's hint in that colour, never in a faded copy of it", () => {
    const faded = (fs.readdirSync(SRC, { recursive: true }) as string[])
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
      .filter((file) => /placeholder:text-[a-z-]+\/\d/.test(fs.readFileSync(path.join(SRC, file), "utf8")));
    expect(faded, "placeholder:text-muted-foreground, with no /opacity").toEqual([]);
  });
});

describe("a bright block at night", () => {
  const sheet = popCss(HUES);
  const cards = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({ selector: m[1], vars: Object.fromEntries(m[2].split(";").map((d) => [d.slice(0, d.indexOf(":")), d.slice(d.indexOf(":") + 1)])) }))
    .filter((r) => r.vars["--pop-card-fill"]);

  it.each(NIGHTS)("$id: a card that sets its fill sets every letter colour, and each reads on it", ({ id, look }) => {
    const mine = cards.filter((r) => r.selector.includes(`[data-theme="${id}"]`));
    expect(mine.length).toBeGreaterThan(0);
    for (const { selector, vars } of mine) {
      for (const role of TEXT_ROLES) {
        expect(vars, `${selector} sets a fill and not ${role}`).toHaveProperty([role]);
        // `initial` falls back to the theme's own danger or good colour.
        const { destructive, success } = THEME_TOKENS[id].colors;
        const colour = vars[role] === "initial" ? (role === "--pop-ok-text" ? success : destructive) : vars[role];
        expect(contrast(colour, vars["--pop-card-fill"]), `${selector}: ${role} ${colour} on ${vars["--pop-card-fill"]}`).toBeGreaterThanOrEqual(TEXT);
      }
      expect(vars, `${selector} sets a fill and not ${PICTURE}`).toHaveProperty([PICTURE]);
      expect(vars[PICTURE], `${selector}: the title's picture (HOUP-1187)`).toBe(vars["--pop-card-fill"] === look.panel ? "initial" : look.ink);
      expect(contrast(vars["--pop-btn-text"], vars["--pop-btn"]), `${selector}: button words`).toBeGreaterThanOrEqual(TEXT);
    }
    expect(contrast(look.ink, THEME_TOKENS[id].colors.primary), "ink on a chip in the theme's own colour").toBeGreaterThanOrEqual(TEXT);
  });

  it("letters the words and icons of a pick-one bar in ink (HOUP-1187)", () => {
    const bar = RULES.filter((r) => r.selector.startsWith('[data-look="dark"] [data-slot="segmented"]') && r.selector.includes("button") && r.body.includes("--muted-foreground"));
    expect(bar).toHaveLength(1);
    expect(bar[0].body).toContain("--muted-foreground: var(--look-ink-soft)");
    expect(bar[0].body).toContain("--foreground: var(--pop-ink)");
  });

  it("gives ink letters to everything a rule fills with a bright colour", () => {
    const inked = RULES.filter((r) => [...TEXT_ROLES, PICTURE].every((role) => new RegExp(`${role}:\\s*var\\(--(pop-ink|look-ink-soft)\\)`).test(r.body))).flatMap((r) => alternatives(r.selector));
    // Boxes with words of any kind inside them. A sticker button carries its own `--pop-btn-text`, a bar or a cell no words.
    const BRIGHT = /(?:background(?:-color)?|--pop-card-fill):\s*var\(--(?:primary|pop-page|look-warn-chip|look-today|row-fill)\)/;
    const filled = RULES.filter((r) => r.selector.startsWith("[data-look") && BRIGHT.test(r.body))
      .flatMap((r) => alternatives(r.selector))
      .filter((s) => !/button|> \*$|^span\[/.test(s));
    expect(filled.length).toBeGreaterThan(5);
    const missing = filled.filter((s) => !inked.some((i) => i === s || i.startsWith(`${s} `)));
    expect(missing, "add it to the rule that inks anything filled bright at night").toEqual([]);
  });
});

describe("small letters in the interactive colour by day", () => {
  const LIGHTS = LOOKS.flatMap(({ id, look }) => (look.dark ? [] : [{ id, look }]));
  it.each(LIGHTS)("$id: every card that sets its fill sets a link colour that reads on it", ({ id, look }) => {
    expect(rulesFor('[data-look="light"] [class~="text-primary"]').map((r) => r.body).join()).toContain("var(--pop-link-text, var(--look-link))");
    const cards = [...popCss(HUES).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes(`[data-theme="${id}"]`) && m[2].includes("--pop-card-fill:"));
    expect(cards.length).toBeGreaterThan(HUES.length);
    for (const [, selector, body] of cards) {
      const [fill, link] = ["--pop-card-fill", "--pop-link-text"].map((name) => body.match(new RegExp(`${name}:(#[0-9A-Fa-f]{6})`))?.[1]);
      expect(link, `${selector} sets a fill and no --pop-link-text`).toBeDefined();
      expect(contrast(link!, fill!), `${selector}: ${link} on ${fill}`).toBeGreaterThanOrEqual(TEXT);
    }
    expect(contrast(look.link, look.panel)).toBeGreaterThan(contrast(THEME_TOKENS[id].colors.primary, look.panel));
  });
});

describe("the parts with a fill of their own", () => {
  const body = (selector: string) => {
    const found = rulesFor(selector);
    expect(found.length, `no rule for ${selector}`).toBeGreaterThan(0);
    return found.map((r) => r.body).join(";");
  };

  it("a field letters itself, also inside a bright block", () => {
    const field = RULES.find((r) => r.selector.startsWith('[data-look] :is([data-slot="input"]') && r.body.includes("--pop-field"));
    expect(field?.body).toMatch(/--foreground: var\(--look-text\)/);
    expect(field?.body).toMatch(/--muted-foreground: var\(--look-text-soft\)/);
    for (const { id, look } of LOOKS) {
      const fills = [...popCss(HUES).matchAll(new RegExp(`\\[data-theme="${id}"\\][^{}]*\\{[^{}]*--pop-field:(#[0-9A-Fa-f]{6})`, "g"))].map((m) => m[1]);
      expect(fills.length).toBeGreaterThan(5);
      for (const fill of new Set(fills)) {
        expect(contrast(look.text, fill), `${id}: words in a ${fill} field`).toBeGreaterThanOrEqual(TEXT);
        expect(contrast(look.textSoft, fill), `${id}: hint in a ${fill} field`).toBeGreaterThanOrEqual(TEXT);
      }
    }
  });

  it("a control with no fill never keeps the sticker's letters", () => {
    // Off, ghost and cancel buttons draw on whatever is behind them, so their words follow the text around them.
    const bare = RULES.filter((r) => r.selector.startsWith("[data-look]") && /button|cancel/.test(r.selector) && /background: transparent !important/.test(r.body) && /(^|[^-])color: var\(--foreground\)/.test(r.body));
    expect(bare.length).toBeGreaterThan(2);
    expect(bare.filter((r) => !r.body.includes("--pop-btn-text: var(--foreground)")).map((r) => r.selector)).toEqual([]);
  });

  it("a recess tint never outweighs a part with a look of its own", () => {
    const tints = RULES.filter((r) => /\[class~="bg-muted\/40"\]/.test(r.selector) && /background-color: (var\(--pop-muted-in|color-mix)/.test(r.body));
    expect(tints.map((r) => r.selector.startsWith(":where("))).toEqual([true]);
    for (const { id, look } of LOOKS) {
      if (look.dark) expect(contrast(look.text, look.rule), `${id}: words in a recess`).toBeGreaterThanOrEqual(TEXT);
    }
  });

  it("a picked list row at night stays a row, not a sticker", () => {
    const sticker = RULES.filter((r) => r.selector.startsWith('[data-look="dark"]') && /button[^,]*, select\):is\(\[class~="bg-muted"\]/.test(r.selector));
    expect(sticker.length).toBeGreaterThan(0);
    for (const { selector } of sticker) expect(selector).toContain('button:not([data-slot="list-item"])');
  });

  it("an icon or outline with no fill takes the text colour around it", () => {
    expect(body("[data-look] [data-unassigned]")).toContain("dashed var(--foreground)");
    expect(body("[data-look] [data-unassigned] svg")).toContain("color: var(--foreground)");
    expect(body('[data-slot="property-not-set-row"] .hue-tile svg')).toContain("color: inherit !important");
    for (const { id, look } of LOOKS) expect(contrast(look.text, look.panel), id).toBeGreaterThanOrEqual(SHAPE);
  });
});

it("knows the looks it speaks for", () => {
  expect(LOOKS.map(({ look }) => look)).toEqual(expect.arrayContaining([POP_LOOKS.day, POP_LOOKS.night]));
});
