// A shared part takes the same settings on web and on the phone (HOUP-1082).
// A look changes a part through its props (variant, size, tone, bordered,
// pressable), so a prop that only one side has is a look that only one side
// can wear, and the other side's screens draw it by hand.
//
// The test reads the props of every component that both
// apps/web/src/components/ui and packages/ui export under one name. It fails
// on a prop that one side lacks, and on a choice ("sm" | "md") with other
// values. Give the other side the prop, with the same name and values.
//
// Not counted: what the platform itself brings (className, style, children,
// native props passed through, and rowId: only the phone's lists reuse a row's
// view for the next item, so only its parts must hear which item it is), and the two names each platform has for a
// press and a screen reader label. The baseline holds the rest, each with its
// reason, and only shrinks (scripts/guard-baseline.mjs).
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";
import { TWIN_PROPS_BASELINE } from "./twin-props-baseline";

const ROOT = path.resolve(__dirname, "../../../..");
const PLATFORM = new Set(["className", "textClassName", "inputClassName", "style", "children", "ref", "id", "htmlFor", "asChild", "testID", "rowId"]);
const SAME: Record<string, string> = { onClick: "onPress", ariaLabel: "accessibilityLabel", "aria-label": "accessibilityLabel", inputMode: "keyboardType" };
/** Native props: a side that passes its platform's own props through has these too. */
const NATIVE = new Set(["onPress", "onLongPress", "accessibilityLabel", "disabled", "open", "onOpenChange", "keyboardType", "onSubmitEditing", "returnKeyType", "hidden"]);

/** Prop name to its values, sorted ("md | sm"), or "" for a prop that is not a choice. */
type Props = Map<string, string>;
interface Part {
  props: Props;
  /** It passes native props through (`...props`). */
  rest: boolean;
}

/** The components of some files, by name, with the props of each. */
export function parts(files: Record<string, string>): Map<string, Part> {
  type Decl = ts.InterfaceDeclaration | ts.TypeAliasDeclaration | ts.Expression;
  const all = new Map<string, Decl>();
  const byFile = new Map<ts.SourceFile, Map<string, Decl>>();
  const sources = Object.entries(files).map(([name, text]) => ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  for (const sf of sources) {
    const own = new Map<string, Decl>();
    for (const s of sf.statements) {
      if (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) own.set(s.name.text, s);
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer) own.set(d.name.text, d.initializer);
    }
    byFile.set(sf, own);
    for (const [name, decl] of own) all.set(name, decl);
  }
  // A name means what its own file says first: many files have a `Props`.
  const find = (name: string, at: ts.Node): Decl | undefined => byFile.get(at.getSourceFile())?.get(name) ?? all.get(name);
  const isType = (d: Decl | undefined): d is ts.InterfaceDeclaration | ts.TypeAliasDeclaration => !!d && (ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d));

  const choices = (t: ts.TypeNode | undefined, depth = 0): string[] | null => {
    if (!t || depth > 4) return null;
    if (ts.isLiteralTypeNode(t)) return ts.isStringLiteral(t.literal) || ts.isNumericLiteral(t.literal) ? [t.literal.text] : null;
    if (ts.isParenthesizedTypeNode(t)) return choices(t.type, depth);
    if (ts.isUnionTypeNode(t)) {
      const all = t.types.map((x) => choices(x, depth));
      return all.every((x) => x) ? all.flatMap((x) => x!) : null;
    }
    if (ts.isTypeReferenceNode(t)) {
      const hit = find(t.typeName.getText(), t);
      return hit && ts.isTypeAliasDeclaration(hit) ? choices(hit.type, depth + 1) : null;
    }
    // `keyof typeof TONES`: the names in the table.
    if (ts.isTypeOperatorNode(t) && t.operator === ts.SyntaxKind.KeyOfKeyword && ts.isTypeQueryNode(t.type)) {
      let table = find(t.type.exprName.getText(), t);
      while (table && (ts.isAsExpression(table) || ts.isSatisfiesExpression(table))) table = table.expression;
      return table && ts.isObjectLiteralExpression(table) ? table.properties.map((p) => p.name?.getText().replace(/['"]/g, "") ?? "") : null;
    }
    return null;
  };

  const read = (node: ts.Node | undefined, part: Part, left = new Set<string>(), depth = 0): void => {
    if (!node || depth > 8) return;
    if (ts.isTypeLiteralNode(node) || ts.isInterfaceDeclaration(node)) {
      for (const m of node.members) {
        if (!m.name) continue;
        const own = m.name.getText().replace(/['"]/g, "");
        const name = SAME[own] ?? own;
        if (PLATFORM.has(own) || left.has(own)) continue;
        const list = ts.isPropertySignature(m) ? choices(m.type) : null;
        part.props.set(name, list ? [...new Set(list)].sort().join(" | ") : "");
      }
      if (ts.isInterfaceDeclaration(node)) for (const h of node.heritageClauses ?? []) for (const x of h.types) named(x.expression, x.typeArguments, part, left, depth);
    } else if (ts.isTypeAliasDeclaration(node) || ts.isParenthesizedTypeNode(node)) read(node.type, part, left, depth + 1);
    else if (ts.isIntersectionTypeNode(node) || ts.isUnionTypeNode(node)) for (const t of node.types) read(t, part, left, depth + 1);
    else if (ts.isTypeReferenceNode(node)) named(node.typeName, node.typeArguments, part, left, depth);
  };
  const named = (at: ts.Node, args: ts.NodeArray<ts.TypeNode> | undefined, part: Part, left: Set<string>, depth: number): void => {
    const name = at.getText();
    const hit = find(name, at);
    if (isType(hit)) return read(hit, part, left, depth + 1);
    if (/^(Readonly|Partial|Required)$/.test(name)) return read(args?.[0], part, left, depth + 1);
    if (name === "Omit") return read(args?.[0], part, new Set([...left, ...(args?.[1]?.getText().match(/[\w-]+/g) ?? [])]), depth + 1);
    const table = name === "VariantProps" ? /typeof (\w+)/.exec(args?.[0]?.getText() ?? "")?.[1] : undefined;
    const call = table ? find(table, at) : undefined;
    if (!call || !ts.isCallExpression(call)) {
      if (!table) part.rest = true;
      return;
    }
    const config = call.arguments.find(ts.isObjectLiteralExpression);
    const variants = config?.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && p.name.getText() === "variants")?.initializer;
    if (!variants || !ts.isObjectLiteralExpression(variants)) return;
    for (const v of variants.properties) {
      if (!ts.isPropertyAssignment(v) || !v.name || !ts.isObjectLiteralExpression(v.initializer)) continue;
      const list = v.initializer.properties.map((o) => o.name?.getText().replace(/['"]/g, "") ?? "");
      part.props.set(v.name.getText(), list.every((x) => x === "true" || x === "false") ? "" : list.sort().join(" | "));
    }
  };

  const out = new Map<string, Part>();
  const add = (name: string, body: ts.Node | undefined): void => {
    let fn = body;
    while (fn && ts.isCallExpression(fn)) fn = fn.arguments[0];
    if (!/^[A-Z]/.test(name) || !fn) return;
    if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn) && !ts.isFunctionDeclaration(fn)) return;
    const part: Part = { props: new Map(), rest: false };
    read(fn.parameters[0]?.type, part);
    out.set(name, part);
  };
  for (const sf of sources) {
    const listed = new Set<string>();
    for (const s of sf.statements) if (ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) listed.add(e.name.text);
    for (const s of sf.statements) {
      const exported = ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      if (ts.isFunctionDeclaration(s) && s.name && (exported || listed.has(s.name.text))) add(s.name.text, s);
      if (ts.isVariableStatement(s))
        for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && (exported || listed.has(d.name.text))) add(d.name.text, d.initializer);
    }
  }
  return out;
}

/** "Part.prop: web only" for each setting that the two sides do not share. */
export function drifts(web: Map<string, Part>, phone: Map<string, Part>): string[] {
  const out: string[] = [];
  for (const [name, w] of web) {
    const p = phone.get(name);
    if (!p) continue;
    for (const [prop, list] of w.props) {
      if (!p.props.has(prop)) {
        if (!(p.rest && NATIVE.has(prop))) out.push(`${name}.${prop}: web only`);
      } else if (list !== p.props.get(prop)) out.push(`${name}.${prop}: ${list || "not a choice"} on web, ${p.props.get(prop) || "not a choice"} on the phone`);
    }
    for (const prop of p.props.keys()) if (!w.props.has(prop) && !(w.rest && NATIVE.has(prop))) out.push(`${name}.${prop}: phone only`);
  }
  return out.sort();
}

const files = (...dirs: string[]) =>
  Object.fromEntries(
    dirs.flatMap((d) =>
      fs
        .readdirSync(path.join(ROOT, d))
        .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
        .map((f) => [`${d}/${f}`, fs.readFileSync(path.join(ROOT, d, f), "utf8")])
    )
  );

describe("the parts that web and phone share", () => {
  it("take the same settings on both", () => {
    // Core's types and tables are read too: a part may take its choices from there.
    const web = parts({ ...files("packages/core/src"), ...files("apps/web/src/components/ui") });
    const phone = parts({ ...files("packages/core/src"), ...files("packages/ui/src/components", "packages/ui/src/primitives") });
    // The scan itself: a moved folder must not pass for the wrong reason.
    expect([...web.keys()].filter((n) => phone.has(n)).length).toBeGreaterThan(90);
    checkBaseline({
      name: "TWIN_PROPS_BASELINE",
      counts: drifts(web, phone),
      baseline: Object.keys(TWIN_PROPS_BASELINE),
      fix: "give the other side's part the same setting, with the same name and values",
    });
  });

  it("finds a setting that one side lacks, and a choice with other values", () => {
    const web = parts({ "a.tsx": `const v = cva("", { variants: { size: { sm: "", lg: "" } } }); export function Chip({ size }: React.ComponentProps<"button"> & VariantProps<typeof v> & { ariaLabel?: string }) {}` });
    const phone = parts({ "a.tsx": `type S = 'sm' | 'md'; export interface P extends Omit<ViewProps, 'x'> { size?: S; glow?: boolean; onPress(): void } export const Chip = React.memo(function Chip({ size }: P) {});` });
    expect(drifts(web, phone)).toEqual(["Chip.glow: phone only", "Chip.size: lg | sm on web, md | sm on the phone"]);
  });

  it("reads a type from its own file first, and the choices of a table", () => {
    const web = parts({
      "a.tsx": `interface Props { tone?: keyof typeof TONES } export function Chip({ tone }: Props) {}`,
      "b.tsx": `interface Props { left: number } export function Row({ left }: Props) {}`,
      "looks.ts": `export const TONES = { good: "", bad: "" } as const satisfies Record<string, string>;`,
    });
    const phone = parts({ "a.tsx": `export function Chip({ tone }: { tone?: 'good' | 'bad' | 'glow' }) {} export function Row({ left }: { left: number }) {}` });
    expect(drifts(web, phone)).toEqual(["Chip.tone: bad | good on web, bad | glow | good on the phone"]);
  });
});
