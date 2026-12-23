// Code that the web app and the phone app share lives once, in packages/core
// (HOUP-1081). When this test arrived about 190 labels, option lists, tone
// tables, prop types and small helpers were written word for word in both, so
// a change to one left the other behind.
//
// The test reads every top-level declaration of apps/web and of the phone
// (apps/mobile and packages/ui) and fails on one with the same name and the
// same text on both sides. Move it to core (a module's own file is
// packages/core/src/modules/<id>/<id>-parts.ts, a shared part's is
// packages/core/src/ui-parts.ts) and import it on both. Then both apps' code
// is one import, which this test does not count.
//
// Not counted: icon modules and tables of icons (each app has its own icon
// components), and declarations under 40 characters. The baseline holds what
// is left, and only shrinks (scripts/guard-baseline.mjs).
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";
import { TWIN_CODE_BASELINE } from "./twin-code-baseline";

const ROOT = path.resolve(__dirname, "../../../..");
const MIN_CHARS = 40;
const ICON_MODULE = /lucide|phosphor|icons?$|section-icons|weather-icons|define-icon/;

interface Declaration {
  name: string;
  text: string;
  file: string;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "icons" || e.name === "test" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(e.name) && !/\.(test|stories|d)\.tsx?$/.test(e.name) ? [full] : [];
  });
}

const printer = ts.createPrinter({ removeComments: true });

/** The top-level declarations of one file, with comments, quotes and spacing evened out. */
export function declarations(file: string, source: string): Declaration[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const icons = new Set<string>();
  for (const s of sf.statements) {
    if (!ts.isImportDeclaration(s) || !ICON_MODULE.test((s.moduleSpecifier as ts.StringLiteral).text)) continue;
    const names = s.importClause?.namedBindings;
    if (names && ts.isNamedImports(names)) for (const e of names.elements) icons.add(e.name.text);
  }
  const out: Declaration[] = [];
  const add = (name: string, node: ts.Node) => {
    let usesIcon = false;
    const look = (n: ts.Node) => {
      if (ts.isIdentifier(n) && icons.has(n.text)) usesIcon = true;
      ts.forEachChild(n, look);
    };
    look(node);
    const text = printer
      .printNode(ts.EmitHint.Unspecified, node, sf)
      .replace(/\s+/g, " ")
      .replace(/["`]/g, "'")
      .replace(/, ?(?=[\])}])/g, " ")
      .replace(/([[(]) | (?=[\])])/g, "$1")
      .replace(/ +/g, " ")
      .replace(/^export (default )?/, "");
    if (!usesIcon && text.length >= MIN_CHARS) out.push({ name, text, file: path.relative(ROOT, file) });
  };
  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s) && s.name) add(s.name.text, s);
    else if (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) add(s.name.text, s);
    else if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) add(d.name.text, d);
  }
  return out;
}

/** `file: name` of each web declaration that the phone has word for word. */
export function writtenTwice(web: Declaration[], phone: Declaration[]): string[] {
  const onPhone = new Set(phone.map((d) => `${d.name} ${d.text}`));
  return [...new Set(web.filter((d) => onPhone.has(`${d.name} ${d.text}`)).map((d) => `${d.file}: ${d.name}`))].sort();
}

const read = (dir: string) => sourceFiles(path.join(ROOT, dir)).flatMap((f) => declarations(f, fs.readFileSync(f, "utf8")));

describe("code the web and the phone share", () => {
  it("is written once, in core", () => {
    const web = read("apps/web/src");
    const phone = [...read("apps/mobile/src"), ...read("packages/ui/src")];
    // The scan itself: a moved folder must not pass for the wrong reason.
    expect(web.length).toBeGreaterThan(2000);
    expect(phone.length).toBeGreaterThan(2000);
    checkBaseline({
      name: "TWIN_CODE_BASELINE",
      counts: writtenTwice(web, phone),
      baseline: TWIN_CODE_BASELINE,
      fix: "the phone has the same declaration: move it to packages/core and import it in both apps",
    });
  });

  it("sees through quotes, spacing, comments, trailing commas and export", () => {
    const web = declarations("a.tsx", 'export const TABS = [\n  // first\n  { value: "one", label: "One" },\n  { value: "two", label: "Two" },\n];');
    const phone = declarations("b.tsx", "const TABS = [{ value: 'one', label: 'One' }, { value: 'two', label: 'Two' }];");
    expect(writtenTwice(web, phone)).toEqual([`${path.relative(ROOT, "a.tsx")}: TABS`]);
  });

  it("leaves tables of icons alone", () => {
    const table = "const GLYPH = { milk: Milk, bread: Bread, eggs: Egg, water: Droplet };";
    expect(declarations("a.tsx", `import { Milk } from "@/components/ui/icons";\n${table}`)).toEqual([]);
    expect(declarations("a.tsx", table)).toHaveLength(1);
  });
});
