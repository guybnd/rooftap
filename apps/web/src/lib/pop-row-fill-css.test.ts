// Pop due rows (Guy's picks H and K, Dec 6 and 7): a to-do due today or
// overdue is a filled row, on Home and in the Tasks list card. A list wraps
// its rows (arrive slices), so a rule that asks for a direct child of the
// list lost the fill, and the night row kept its ink text on the dark card
// (HOUP-820). The fill and the ink text go on the row itself.
import fs from "node:fs";
import path from "node:path";
import { POP_LOOKS } from "@homeup/core";
import { describe, expect, it } from "vitest";
import { popCss } from "./pop-css";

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
    // One fill for every look: the row sets the colour its look wears (core popDueFill).
    expect(rule('[data-look] .pop-row[data-due]')).toContain("background: var(--row-fill)");
  });

  it("letters every text role in ink on a filled night row", () => {
    // On the row's list item only: the snooze picker inside the row is a dark panel and keeps its own roles.
    expect(rule('[data-look] .pop-row[data-due]')).not.toContain("--foreground");
    const night = rule('[data-look="dark"] .pop-row[data-due] [data-slot="list-item"]');
    for (const role of ["--foreground", "--card-foreground", "--muted-foreground", "--pop-warn-text", "--pop-muted-in"]) expect(night).toContain(role);
  });

  // HOUP-1155: the newest comment under a due to-do was ink on its own dark pill.
  it("a piece with its own fill keeps the night's own letters on a filled row", () => {
    const night = POP_LOOKS.night;
    const own = /[^}]*\[data-own-fill\]\{([^}]*)\}/.exec(popCss([]))?.[1] ?? "";
    for (const part of [`--foreground:${night.text}`, `--muted-foreground:${night.textSoft}`, `--own-fill-under:${night.panel}`]) expect(own).toContain(part);
    const line = fs.readFileSync(path.join(__dirname, "../components/comment-line.tsx"), "utf8");
    expect(line).toContain("data-own-fill");
    expect(line).toContain("var(--own-fill-under, transparent)");
  });
});
