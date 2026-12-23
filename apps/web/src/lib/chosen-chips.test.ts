// A chip that is on reads as on, in every look. Pop fills every chip that is
// off with a bright sticker colour, so a chosen one in the pale primary tint
// was the palest in its row: days of a reminder, recipe filters, the Costs
// windows. globals.css draws the chosen one from its aria state, so a chip
// that is on must also say so.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(__dirname, "..");
const read = (file: string) => fs.readFileSync(path.join(SRC, file), "utf8");
const css = read("app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** The words of each opening `<button ...>` tag, braces and arrow functions included. */
function buttonTags(source: string): string[] {
  const tags: string[] = [];
  for (let at = source.indexOf("<button"); at >= 0; at = source.indexOf("<button", at + 7)) {
    let depth = 0;
    let end = at;
    for (; end < source.length; end++) {
      if (source[end] === "{") depth++;
      else if (source[end] === "}") depth--;
      else if (source[end] === ">" && depth === 0) break;
    }
    tags.push(source.slice(at, end));
  }
  return tags;
}

describe("a chosen chip", () => {
  const at = css.indexOf('[data-look] button[class~="border"]:is([aria-checked="true"]');
  const rule = css.slice(at, css.indexOf("\n}", at));
  const selector = rule.slice(0, rule.indexOf("{"));

  it("is filled with the accent, by day and by night", () => {
    expect(at).toBeGreaterThan(0);
    expect(rule).toContain("background-color: var(--pop-accent);");
    expect(rule).toContain("color: var(--pop-ink);");
    expect(rule).toContain('[data-look="dark"] & { background-color: var(--look-accent); }');
  });

  it("covers a closed chip that holds a value, and every tint a chosen chip wears", () => {
    expect(selector).toContain("[data-on]");
    for (const tint of ["bg-primary/10", "bg-primary/15", "bg-foreground/5", "bg-destructive/10"]) expect(selector).toContain(`[class~="${tint}"]`);
    expect(read("components/ui/item-sheet.tsx")).toContain("data-on={lit || undefined}");
  });

  it("leaves the chips whose colour has a meaning alone, and puts no tick in a full-width row", () => {
    expect(selector).toContain(':not([data-look="light"] .choice-sticker > *)');
    expect(rule).toContain(':not([class~="w-full"])::before');
  });

  it("shows the keyboard's place", () => {
    expect(css).toMatch(/\[data-look\] button\[class~="border"\]:focus-visible \{ outline: /);
  });

  it("that ticks several is not dressed as a square tick box", () => {
    expect(css).not.toMatch(/\[role="checkbox"\]\)? \{/);
  });

  it("says that it is on, which is what the look reads", () => {
    const files = (fs.readdirSync(SRC, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
    const silent = files.flatMap((file) =>
      buttonTags(read(file))
        // Picks between two dresses, and one of them is the chosen one.
        .filter((tag) => /\?\s*(?:CHIP_ON|['"]border-primary[^'"]*(?<!:)bg-primary\/1[05])|&& CHIP_ON|chipClass\(/.test(tag))
        .filter((tag) => !/aria-(checked|pressed|expanded)/.test(tag))
        .map((tag) => `${file}: ${tag.replace(/\s+/g, " ").slice(0, 90)}`),
    );
    expect(silent, "add aria-pressed (or aria-checked) to the chip").toEqual([]);
  });
});
