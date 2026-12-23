// Things that must stay inside what holds them: a row that scrolls reaches its
// first item, a long word stays in its card, a bar stays on one line, and
// large browser text pushes nothing off the screen.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(__dirname, "..");
const read = (file: string) => fs.readFileSync(path.join(SRC, file), "utf8");
const css = read("app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");

describe("what must fit", () => {
  it("a row that scrolls sideways is never centred with justify-center, which hides its first items for good", () => {
    const centred = (fs.readdirSync(SRC, { recursive: true }) as string[])
      .filter((file) => file.endsWith(".tsx"))
      .filter((file) => (read(file).match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g) ?? []).some((s) => /(^|[\s"'`])justify-center\b/.test(s) && /(^|[\s"'`])overflow-x-(auto|scroll)\b/.test(s)));
    expect(centred, "centre the inner row with mx-auto").toEqual([]);
  });

  it("breaks a long word anywhere on the page", () => {
    expect(css).toMatch(/\n  body \{[^}]*overflow-wrap: break-word/);
  });

  it("lets a long word break where the text's own box would grow with it", () => {
    // A box in a flex row is as wide as its longest word unless that word may break anywhere.
    expect(read("components/ui/now-card.tsx")).toMatch(/line-clamp-2 \[overflow-wrap:anywhere\][^"]*">\{title\}/);
    expect(read("components/ui/list-item.tsx").match(/data-slot="list-item-meta"[\s\S]{0,420}/)?.[0]).toContain("[overflow-wrap:anywhere]");
  });

  it("the phone tabs share the bar, so none leaves the screen when text is large", () => {
    const bar = read("components/section-switcher.tsx");
    expect(bar).not.toMatch(/min-w-11 [^"]*flex-col/);
    expect(bar.match(/relative flex min-w-0 flex-1 [^"]*flex-col/g)).toHaveLength(2);
  });

  it("a pick-one bar is one line", () => {
    expect(css).toMatch(/\[data-look\] \[data-slot="segmented"\]:not\(:has\(> :nth-child\(5\)\)\) \{\s*flex-wrap: nowrap;/);
  });

  it("a page heading's marker is as wide as its words", () => {
    const heading = css.match(/\[data-look\] h2\[class~="font-heading"\]:not\([^{]*\) \*\) \{([^}]*)\}/)?.[1];
    expect(heading).toContain("width: fit-content");
  });

  it("a headline tile's label is never cut", () => {
    expect(read("components/ui/stat-tile.tsx")).toMatch(/<p className="text-xs text-muted-foreground">\{label\}/);
  });

  it("a tile's description is read to its end when you pick your tiles", () => {
    expect(read("components/module-picker.tsx")).toMatch(/<span className="text-xs text-muted-foreground">\{m\.description\}/);
  });

  it("a picker with no padding of its own keeps its words inside its pill", () => {
    expect(css).toMatch(/\[data-look\] select\[class~="p-0"\] \{[^}]*padding/);
  });

  it("empty Home points at nothing that is not on the screen", () => {
    expect(read("app/home/today-hero.tsx")).toContain("Nothing on the agenda. Add a task to get started.");
    expect(read("app/home/today-hero.tsx")).not.toContain("task above");
  });
});
