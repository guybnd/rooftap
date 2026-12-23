// Money is shown in the household's currency, so no screen types the dollar
// sign itself: a home on euros read "$1840.00" over a field in "€".
//
// - A shown amount goes through core formatMoney.
// - A symbol next to a number field or a plain number is core currencySymbol().
//
// This fails a dollar sign typed right before a value: in JSX text before an
// expression, at the end of a template's text before a value, in "$" + value,
// and an attribute that is the sign alone (prefix="$"). It reads the syntax
// tree, so the sign that opens a template's own value is not taken for one.
// The files below keep theirs for the reason next to each. The list only
// shrinks (scripts/guard-baseline.mjs).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";

const repoRoot = path.resolve(__dirname, "../../../..");

const BASELINE: Record<string, { count: number; reason: string }> = {
  "packages/core/src/ai-providers.ts": { count: 1, reason: "AI providers' prices, which are in US dollars" },
  "packages/core/src/modules/assistant/assistant-view.ts": { count: 2, reason: "what the Assistant's AI use cost, billed in US dollars" },
  "packages/core/src/modules/calendar/event-import.ts": { count: 1, reason: "a ticket's own price in an event's notes, next to the ticket's currency code" },
};

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src"], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes("__tests__") && !f.includes("database.types"));
}

/** How many times a dollar sign is typed right before a value. */
function typedDollars(source: string, name = "x.tsx"): number {
  // Outside JSX a typed sign is "$$" or a quoted one: most files have neither, and parsing is the slow part.
  if (!(name.endsWith(".tsx") ? /\$/ : /\$\$|\$["'`]/).test(source)) return 0;
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let found = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node) && node.text.trimEnd().endsWith("$")) {
      const siblings = (node.parent as ts.JsxElement | ts.JsxFragment).children;
      const next = siblings[siblings.indexOf(node) + 1];
      if (next && ts.isJsxExpression(next)) found++;
    } else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node)) {
      if (node.text.endsWith("$")) found++;
    } else if (ts.isStringLiteralLike(node) && node.text.endsWith("$")) {
      const up = node.parent;
      if (ts.isBinaryExpression(up) && up.operatorToken.kind === ts.SyntaxKind.PlusToken && up.left === node) found++;
      else if (node.text === "$" && ts.isJsxAttribute(up)) found++;
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("a typed dollar sign", () => {
  it("is found before a value, and nowhere else", () => {
    expect(typedDollars("const a = <b>{x ? '~' : ''}${amount.toFixed(2)}</b>;")).toBe(1);
    expect(typedDollars("const a = <b>{` of $${total}`}</b>;")).toBe(1);
    expect(typedDollars("const a = <Field prefix=\"$\" />;")).toBe(1);
    expect(typedDollars("const a = '$' + n;")).toBe(1);
    expect(typedDollars("const a = <b className={`w-${n}`}>{`${n}%`} costs $5</b>;")).toBe(0);
  });

  it("is not on any screen", () => {
    const counts: Record<string, number> = {};
    for (const file of sourceFiles()) {
      const n = typedDollars(readFileSync(path.join(repoRoot, file), "utf8"), file);
      if (n) counts[file] = n;
    }
    checkBaseline({
      name: "typed-dollar BASELINE (signs)",
      counts,
      baseline: Object.fromEntries(Object.entries(BASELINE).map(([f, b]) => [f, b.count])),
      fix: "Show money with core formatMoney, or put core currencySymbol() before a plain number.",
    });
  });
});
