// Pop due rows (Guy's picks H and K, Dec 6 and 7): a to-do due today or
// overdue is a filled row, on Home and in the Tasks list card. A list wraps
// its rows (arrive slices), so a rule that asks for a direct child of the
// list lost the fill, and the night row kept its ink text on the dark card
// (HOUP-820). The fill and the ink text go on the row itself.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = fs.readFileSync(path.join(__dirname, "../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function rule(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
}

describe("Pop due row fill", () => {
  it("never needs the row to be a direct child of its list", () => {
    expect(css).not.toMatch(/>\s*\.pop-row\[data-due\]/);
  });

  it("fills a due row by day and at night", () => {
    expect(rule('[data-theme^="pop-"] .pop-row[data-due]')).toContain("background: var(--row-fill)");
    expect(rule('[data-theme="pop-night"] .pop-row[data-due]')).toContain("background: var(--row-fill-night)");
  });

  it("letters every text role in ink on a filled night row", () => {
    // On the row's list item only: the snooze picker inside the row is a dark panel and keeps its own roles.
    expect(rule('[data-theme="pop-night"] .pop-row[data-due]')).not.toContain("--foreground");
    const night = rule('[data-theme="pop-night"] .pop-row[data-due] [data-slot="list-item"]');
    for (const role of ["--foreground", "--card-foreground", "--muted-foreground", "--pop-warn-text", "--pop-muted-in"]) expect(night).toContain(role);
  });
});
