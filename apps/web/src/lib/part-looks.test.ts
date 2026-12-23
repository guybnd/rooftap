// The tones and sizes of a part that web and phone share are written once, in
// core part-looks.ts (HOUP-1083). A tone table inside a part is a second copy:
// a new theme or a new tone would then need the same edit in both apps.
//
// The test reads each file that apps/web/src/components/ui and packages/ui
// both have. It finds a table entry that sets a theme colour
// (`danger: "text-destructive"`) or gives a size its classes (`sm: "px-2"`),
// and a class picked by name (`tone === "danger" ? "text-destructive" : ""`).
// Move the table to core and import it on both sides. What only one platform
// has (hover:, focus:, active:) may stay in its part. LEFT_IN_PARTS counts
// what is still in a part, per file, and only shrinks.
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";
import { BUTTON_TONES, LEADING_TILE_SIZES, PILL_TONES } from "@homeup/core";

const ROOT = path.resolve(__dirname, "../../../..");
const WEB = "apps/web/src/components/ui";
const PHONE = ["packages/ui/src/components", "packages/ui/src/primitives"];
const THEME_COLOUR = /(^|\s)(bg|text|border|ring|fill|stroke)-(primary|secondary|muted|success|warning|destructive|foreground|accent|card|background|border|popover|input)(-foreground)?(\/\d+)?(?=\s|$)/;

const LEFT_IN_PARTS: Record<string, number> = {
  // A finger needs a bigger button than a pointer, so each side has its own sizes.
  "packages/ui/src/components/button.tsx": 5,
  "apps/web/src/components/ui/button.tsx": 3,
  "packages/ui/src/components/pill.tsx": 1,
  "apps/web/src/components/ui/pill.tsx": 1,
  "packages/ui/src/components/card.tsx": 1,
  // The phone draws the dialog's own buttons; the web's are shared Buttons.
  "packages/ui/src/components/dialog-host.tsx": 6,
  // The web's chip colours its tones in globals.css (`data-slot="field-chip"`).
  "packages/ui/src/components/field-chip.tsx": 4,
  // Home's own lede size, and the All clear number's highlight.
  "packages/ui/src/components/hero-lede.tsx": 5,
  "apps/web/src/components/ui/hero-lede.tsx": 5,
  // Pop draws the picked accent segment with its own highlight.
  "packages/ui/src/components/segmented-control.tsx": 1,
  "apps/web/src/components/ui/segmented-control.tsx": 1,
};

const SIZE = /^(xs|sm|md|lg|xl|2xl)$/;
const CLASSES = /(^|\s)(size|h|w|p|px|py|text|gap|rounded)-/;
const CHOICE = /^(tone|variant|size|eyebrowTone)$/;

/** Every string in an expression that ends up as its value. */
function texts(n: ts.Node): string[] {
  if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) return [n.text];
  if (ts.isObjectLiteralExpression(n) || ts.isFunctionLike(n) || ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isBinaryExpression(n)) return ts.isBinaryExpression(n) ? texts(n.right) : [];
  if (ts.isConditionalExpression(n)) return [...texts(n.whenTrue), ...texts(n.whenFalse)];
  const out: string[] = [];
  ts.forEachChild(n, (c) => void out.push(...texts(c)));
  return out;
}

/** Whether a condition asks which tone, variant or size the part has: `tone === "danger"`. */
function asksChoice(n: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(n)) return asksChoice(n.expression);
  if (!ts.isBinaryExpression(n)) return false;
  if (n.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return asksChoice(n.left) || asksChoice(n.right);
  const side = ts.isPropertyAccessExpression(n.left) ? n.left.name : n.left;
  return ts.isIdentifier(side) && CHOICE.test(side.text) && ts.isStringLiteralLike(n.right);
}

/** Where a file picks theme colours by name, or classes by size: a table's entry, or `tone === "x" ? ... : ...`. */
export function toneEntries(name: string, source: string): string[] {
  const sf = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const look = (n: ts.Node): void => {
    if (ts.isPropertyAssignment(n)) {
      const key = n.name.getText().replace(/['"]/g, "");
      const own = texts(n.initializer);
      if (own.some((t) => THEME_COLOUR.test(t)) || (SIZE.test(key) && own.some((t) => CLASSES.test(t)))) out.push(`${name}: ${key}`);
    }
    const [asks, picked] = ts.isConditionalExpression(n)
      ? [n.condition, n]
      : ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
        ? [n.left, n.right]
        : [];
    if (asks && picked && asksChoice(asks) && texts(picked).some((t) => THEME_COLOUR.test(t) || CLASSES.test(t))) out.push(`${name}: ${asks.getText()}`);
    ts.forEachChild(n, look);
  };
  look(sf);
  return out;
}

const parts = (dir: string) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));

describe("the tones of the parts that web and phone share", () => {
  it("are one table, in core", () => {
    const web = new Set(parts(WEB));
    const both = PHONE.flatMap((d) => parts(d).filter((f) => web.has(f)).flatMap((f) => [`${d}/${f}`, `${WEB}/${f}`]));
    // The scan itself: a moved folder must not pass for the wrong reason.
    expect(both.length).toBeGreaterThan(60);
    checkBaseline({
      name: "LEFT_IN_PARTS",
      counts: [...new Set(both)].flatMap((f) => toneEntries(f, fs.readFileSync(path.join(ROOT, f), "utf8")).map(() => f)),
      baseline: LEFT_IN_PARTS,
      fix: "move the tone or size into core part-looks.ts and read it on both sides",
    });
  });

  it("are found when a part writes its own", () => {
    expect(toneEntries("a.tsx", `const T = { danger: "font-bold text-destructive", on: ["p-1", "bg-primary/15"], hover: "hover:bg-muted" };`)).toEqual(["a.tsx: danger", "a.tsx: on"]);
    expect(toneEntries("a.tsx", `const S = { sm: "px-2 py-1", md: cn("size-9"), wide: "px-4" };`)).toEqual(["a.tsx: sm", "a.tsx: md"]);
    expect(toneEntries("a.tsx", 'const c = tone === "accent" ? "bg-primary/15" : `p-1 ${x}`; const d = props.size === "sm" && "px-2"; const e = open && "bg-muted";')).toEqual(['a.tsx: tone === "accent"', 'a.tsx: props.size === "sm"']);
  });

  it("colour the box and its letters", () => {
    for (const tone of [...Object.values(BUTTON_TONES), ...Object.values(PILL_TONES)]) expect(tone.text).toMatch(/^text-/);
  });

  it("give a tile's classes the size of its numbers", () => {
    const px = (cls: string) => (/\[(\d+)px\]/.exec(cls) ? Number(/\[(\d+)px\]/.exec(cls)![1]) : Number(/size-(\d+)/.exec(cls)![1]) * 4);
    for (const t of Object.values(LEADING_TILE_SIZES)) {
      const [box, corner] = t.boxClass.split(" ");
      expect([px(box), px(corner), px(t.iconClass)]).toEqual([t.box, t.radius, t.icon]);
    }
  });
});
