// A shared part knows no module (HOUP-1196, Guy, 2026-12-24: "all code should
// be generic"). What a part draws and moves (the drag, its dock, the drop
// places, the look inside, a picker, the Undo list) can be used by the next
// page only while its code names no module's things. So a file of the shared
// parts takes nothing from packages/core/src/modules/<id>/: no import from that
// folder, no name that core's index passes on from it, nothing from a module's
// folder in the app, and no part that is itself one module's drawing. The page
// passes in what is its own (its rows, its pictures, what a drop does).
//
// It cannot see a module's type that lives outside its folder (core types.ts).
//
// Shared parts: packages/ui/src, apps/web/src/components/ui, packages/core/src/carry
// and the few files beside them that they use. The baseline holds the parts that are one module's
// own drawing (a cost row, a folder's picture) or older than the rule. It
// counts names per file and only shrinks (scripts/guard-baseline.mjs). A new
// part of one module belongs in that module's own folder in the app.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';
import { SHARED_PARTS_BASELINE } from './shared-parts-baseline';

const ROOT = path.resolve(__dirname, '../../../..');
const CORE = path.join(ROOT, 'packages/core/src');
const WEB = path.join(ROOT, 'apps/web/src');
const SHARED = ['packages/ui/src', 'apps/web/src/components/ui', 'packages/core/src/carry', 'packages/core/src/tile-colours.ts', 'packages/core/src/undo-list.ts', 'apps/web/src/lib/carry-stage.ts', 'apps/web/src/hooks/use-tile-paint.ts'];
/** They pass every part on, a module's drawings too. */
const INDEXES = new Set(['packages/ui/src/index.ts']);
const MODULES = new Set(readdirSync(path.join(CORE, 'modules')));
const parse = (file: string, text = readFileSync(file, 'utf8')) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const isFile = (at: string) => existsSync(at) && statSync(at).isFile();
/** The file an import of this repo names; `@/` is the web app. */
const fileOf = (from: string, spec: string) => {
  const at = spec === '@homeup/core' ? path.join(CORE, 'index') : spec.startsWith('@/') ? path.join(WEB, spec.slice(2)) : path.resolve(path.dirname(from), spec);
  return ['', '.ts', '.tsx', '/index.ts'].map((end) => at + end).find(isFile);
};
const moduleOf = (file: string) => /packages\/core\/src\/modules\/([\w-]+)\//.exec(file.replaceAll('\\', '/'))?.[1];

/** The names a file exports itself or passes on, each with the module whose folder it comes from. */
function moduleNames(file: string, seen = new Set<string>()): Map<string, string> {
  const names = new Map<string, string>();
  if (seen.has(file)) return names;
  seen.add(file);
  const own = moduleOf(file);
  for (const s of parse(file).statements) {
    if (ts.isExportDeclaration(s) && s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier)) {
      const from = fileOf(file, s.moduleSpecifier.text);
      if (!from) continue;
      const passed = moduleNames(from, new Set(seen));
      if (!s.exportClause) for (const [name, mod] of passed) names.set(name, mod);
      else if (ts.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) if (passed.has((e.propertyName ?? e.name).text)) names.set(e.name.text, passed.get((e.propertyName ?? e.name).text)!);
    } else if (own && ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)) {
      for (const e of s.exportClause.elements) names.set(e.name.text, own);
    } else if (own && ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) names.set(d.name.text, own);
      if ((ts.isFunctionDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isClassDeclaration(s)) && s.name) names.set(s.name.text, own);
    }
  }
  return names;
}

interface Import {
  spec: string;
  /** Null: all of it (`* as core`, `export *`, `import()`). */
  names: string[] | null;
}

/** Everything a file imports or passes on, in any form. */
function importsOf(file: string, text: string): Import[] {
  const found: Import[] = [];
  const look = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : node.exportClause;
      const names = clause && (ts.isNamedImports(clause) || ts.isNamedExports(clause)) ? clause.elements.map((e) => (e.propertyName ?? e.name).text) : null;
      found.push({ spec: node.moduleSpecifier.text, names: names ?? (ts.isImportDeclaration(node) && node.importClause?.name ? ['default'] : null) });
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      found.push({ spec: node.argument.literal.text, names: node.qualifier ? [node.qualifier.getText().split('.')[0]] : null });
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      found.push({ spec: node.arguments[0].text, names: null });
    }
    ts.forEachChild(node, look);
  };
  look(parse(file, text));
  return found;
}

/** The names a file takes from a module: "documents: FolderFace". */
export function takenFromModules(file: string, text: string, passedOn: Map<string, string>): string[] {
  return importsOf(file, text).flatMap(({ spec, names }) => {
    const all = names ?? [spec];
    const inApp = /^@\/(?:components|app)\/([\w-]+)\//.exec(spec)?.[1];
    if (inApp && MODULES.has(inApp)) return all.map((name) => `${inApp}: ${name}`);
    const inCore = /^@homeup\/core\/.*modules\/([\w-]+)/.exec(spec)?.[1];
    if (inCore) return all.map((name) => `${inCore}: ${name}`);
    if (spec !== '@homeup/core' && !spec.startsWith('.')) return [];
    const from = fileOf(file, spec);
    const direct = moduleOf(from ?? `${path.resolve(path.dirname(file), spec)}/`);
    if (direct) return all.map((name) => `${direct}: ${name}`);
    if (from !== path.join(CORE, 'index.ts')) return [];
    return names ? names.flatMap((name) => (passedOn.has(name) ? [`${passedOn.get(name)}: ${name}`] : [])) : [`every module: all of ${spec}`];
  });
}

/** The parts it draws that are one module's own ("folder-motion.tsx"), for a part that is not one of those. */
export function takenFromDrawings(file: string, text: string, drawings: ReadonlySet<string>): string[] {
  if (drawings.has(file) || INDEXES.has(path.relative(ROOT, file))) return [];
  return importsOf(file, text).flatMap(({ spec, names }) => {
    const from = spec.startsWith('.') || spec.startsWith('@/') ? fileOf(file, spec) : undefined;
    return from && drawings.has(from) ? (names ?? ['all']).map((name) => `${path.basename(from)}: ${name}`) : [];
  });
}

describe('shared parts know no module', () => {
  const passedOn = moduleNames(path.join(CORE, 'index.ts'));

  it('sees a name from a module, however it is imported', () => {
    expect(passedOn.get('FolderFace')).toBe('documents');
    expect(passedOn.has('CARRY_HAND')).toBe(false);
    const at = path.join(ROOT, 'packages/ui/src/components/x.tsx');
    expect(takenFromModules(at, "import { CARRY_HAND, type FolderFace as F } from '@homeup/core';", passedOn)).toEqual(['documents: FolderFace']);
    expect(takenFromModules(path.join(CORE, 'carry/x.ts'), "import { folderKey } from '../modules/documents/document-folders';", passedOn)).toEqual(['documents: folderKey']);
    expect(takenFromModules(path.join(CORE, 'carry/x.ts'), "import { popSpring } from '../pop-motion';", passedOn)).toEqual([]);
    expect(takenFromModules(path.join(CORE, 'carry/x.ts'), "import { folderKey } from '../index';", passedOn)).toEqual(['documents: folderKey']);
    expect(takenFromModules(at, "import { DOC_TYPES } from '@homeup/core';", passedOn)).toEqual(['documents: DOC_TYPES']);
    expect(takenFromModules(at, "type F = import('@homeup/core').FolderFace;", passedOn)).toEqual(['documents: FolderFace']);
    expect(takenFromModules(at, "import * as core from '@homeup/core';", passedOn)).toHaveLength(1);
    expect(takenFromModules(at, "export * from '@homeup/core';", passedOn)).toHaveLength(1);
    expect(takenFromModules(path.join(WEB, 'components/ui/x.tsx'), "import { DOC_TYPE_GLYPH } from '@/components/documents/doc-type-glyph';", passedOn)).toEqual(['documents: DOC_TYPE_GLYPH']);
  });

  it("sees a part that draws a module's own picture", () => {
    const [phone, web] = [path.join(ROOT, 'packages/ui/src/components'), path.join(WEB, 'components/ui')];
    const drawings = new Set([path.join(phone, 'folder-motion.tsx'), path.join(phone, 'folder-picture.tsx'), path.join(web, 'folder-motion.tsx')]);
    expect(takenFromDrawings(path.join(phone, 'x.tsx'), "import { FolderMotionPicture } from './folder-motion';", drawings)).toEqual(['folder-motion.tsx: FolderMotionPicture']);
    expect(takenFromDrawings(path.join(web, 'x.tsx'), "import { docFace } from '@/components/ui/folder-motion';", drawings)).toEqual(['folder-motion.tsx: docFace']);
    expect(takenFromDrawings(path.join(phone, 'folder-motion.tsx'), "import { FolderPicture } from './folder-picture';", drawings)).toEqual([]);
  });

  it('adds no part that takes something from a module', () => {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', ...SHARED], { cwd: ROOT, encoding: 'utf8' }).split('\n');
    const parts = [...new Set(files)].filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && existsSync(path.join(ROOT, file))).map((file) => ({ file, at: path.join(ROOT, file), text: readFileSync(path.join(ROOT, file), 'utf8') }));
    const taken = new Map<string, string[]>();
    for (const { file, at, text } of parts) {
      const names = takenFromModules(at, text, passedOn);
      if (names.length > 0) taken.set(file, names);
    }
    const drawings = new Set([...taken.keys()].map((file) => path.join(ROOT, file)));
    for (const { file, at, text } of parts) {
      const names = takenFromDrawings(at, text, drawings);
      if (names.length > 0) taken.set(file, names);
    }
    checkBaseline({
      name: 'SHARED_PARTS_BASELINE',
      counts: new Map([...taken].map(([file, names]) => [file, names.length])),
      baseline: SHARED_PARTS_BASELINE,
      fix: (over: { key: string }[]) => `A shared part takes what it draws from its page. Pass these in, or move the part to its module's own folder:\n${over.map(({ key }) => `  ${key}: ${taken.get(key)?.join(', ')}`).join('\n')}`,
    });
  });
});
