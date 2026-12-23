// Home's today list comes from core buildTodayItems, on web and phone.
//
// buildHeroItems keeps undated to-dos in every range, for the feed's "No date"
// group. A screen that counted its "today" range said 5 to do today over 3
// cards (HOUP-1124). So an app file calls buildHeroItems only with a `range`
// that is not the literal 'today', and takes today's items from buildTodayItems.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

/** The lines that build a today list by hand: buildHeroItems with no `range`, or with 'today'. */
function handBuiltToday(source: string): number[] {
  const file = ts.createSourceFile("f.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === "buildHeroItems") {
      const arg = node.arguments[0];
      const range =
        arg && ts.isObjectLiteralExpression(arg) ? arg.properties.find((p) => p.name?.getText(file) === "range") : undefined;
      const literal = range && ts.isPropertyAssignment(range) && ts.isStringLiteral(range.initializer) ? range.initializer.text : null;
      if (!range || literal === "today") lines.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

describe("today's items (HOUP-1124)", () => {
  it("are never built by hand in an app", () => {
    const files = execFileSync("git", ["grep", "-l", "buildHeroItems(", "--", "apps/web/src", "apps/mobile/src"], { cwd: repoRoot, encoding: "utf8" })
      .split("\n")
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(0);
    const found = files.flatMap((f) => handBuiltToday(readFileSync(path.join(repoRoot, f), "utf8")).map((line) => `${f}:${line}`));
    expect(found, "use core buildTodayItems for a today list").toEqual([]);
  });

  it("finds a call with no range or with 'today', and allows the feed's own range", () => {
    expect(handBuiltToday("buildHeroItems({ tasks });\nbuildHeroItems({ tasks, range: 'today' });")).toEqual([1, 2]);
    expect(handBuiltToday("buildHeroItems({ tasks, range });\nbuildHeroItems({ tasks, range: 'upcoming' });")).toEqual([]);
  });
});
