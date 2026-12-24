// A long list (FlashList) hands a row's cell to another item without mounting
// it again, so plain state in a row outlives its item: a snoozed to-do's fade
// left the next to-do invisible, an open checklist jumped to another to-do, a
// hold menu acted on the wrong grocery, and text typed under one room showed
// under the next. State that belongs to the item goes through `useRowState(id,
// ...)`, an exit through `useRowExit(id, ...)` (both @homeup/ui), and typed
// text into a Map the screen holds. A part that only some rows mount (a tick, a
// name that changes) takes `key={item.id}` instead: another item mounts its own.
//
// This test starts at each FlashList's renderItem, follows the components its
// rows draw through the app, down to the packages/ui parts they use, and counts
// their plain useState, useRef and useSharedValue calls. A sheet or menu the row
// opens is not followed: it mounts as it opens, under the row state that opened it.
//
// BASELINE is what was left on 2026-12-23, read one by one: values the row sets
// again from its props, a finger's press, one-shot motion, and measured sizes.
// It only shrinks (scripts/guard-baseline.mjs).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const APP = path.resolve(__dirname, '..');
const UI = path.resolve(__dirname, '../../../../packages/ui/src');

const BASELINE: Record<string, number> = {
  'apps/mobile/src/components/documents/document-row.tsx DocumentRowView': 1,
  'apps/mobile/src/components/documents/folder-ui.tsx MoveMotion': 4,
  'apps/mobile/src/components/focus-flash.tsx FocusedTarget': 2,
  'apps/mobile/src/features/groceries/grocery-item-card.tsx GroceryItemCardView': 1,
  'packages/ui/src/components/checklist-panel.tsx TaskChecklistPanel': 1,
  'packages/ui/src/components/drag-number-field.tsx DragNumberField': 4,
  'packages/ui/src/components/editable-text.tsx EditableText': 3,
  'packages/ui/src/components/group-card.tsx GroupCardSlice': 1,
  'packages/ui/src/components/list-item.tsx ListGroup': 1,
  'packages/ui/src/components/meter-track.tsx MeterTrack': 1,
  'packages/ui/src/components/pop-lift.tsx PopMineIn': 1,
  'packages/ui/src/components/pop.tsx PopIn': 2,
  'packages/ui/src/components/popover-number-field.tsx PopoverNumberField': 1,
  'packages/ui/src/components/row-host.tsx RowHost': 2,
};

/** The long list, and the page that is one (components/page-scroll.tsx). */
const LISTS: Record<string, string> = { FlashList: '@shopify/flash-list', PageList: '@/components/page-scroll' };

const PLAIN_STATE = new Set(['useState', 'useRef', 'useSharedValue']);
const OPENS_OVER = /(Sheet|Modal|Menu|DatePicker|Viewer)$/;

interface File {
  path: string;
  /** Top-level functions and consts by name. */
  parts: Map<string, ts.Node>;
  /** Where each imported name comes from. */
  imports: Map<string, string>;
}

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'test' ? [] : sources(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

function read(file: string): File {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const parts: File['parts'] = new Map();
  const imports: File['imports'] = new Map();
  for (const s of source.statements) {
    if (ts.isFunctionDeclaration(s) && s.name) parts.set(s.name.text, s);
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer) parts.set(d.name.text, d.initializer);
    if (ts.isImportDeclaration(s) && s.importClause?.namedBindings && ts.isNamedImports(s.importClause.namedBindings))
      for (const e of s.importClause.namedBindings.elements) imports.set(e.name.text, (s.moduleSpecifier as ts.StringLiteral).text);
  }
  return { path: file, parts, imports };
}

const files = [...sources(APP), ...sources(UI)].map(read);
const byPath = new Map(files.map((f) => [f.path.replace(/(\/index)?\.tsx?$/, ''), f]));
const uiParts = new Map(files.filter((f) => f.path.startsWith(UI)).flatMap((f) => [...f.parts.keys()].map((name) => [name, f] as const)));

/** The file that declares `name` as `file` sees it, if it is ours. */
function home(name: string, file: File): File | undefined {
  if (file.parts.has(name)) return file;
  const from = file.imports.get(name);
  if (!from) return undefined;
  if (from === '@homeup/ui') return uiParts.get(name);
  const target = from.startsWith('@/') ? path.join(APP, from.slice(2)) : from.startsWith('.') ? path.join(path.dirname(file.path), from) : null;
  const found = target ? byPath.get(target) : undefined;
  return found?.parts.has(name) ? found : undefined;
}

function walk(node: ts.Node, visit: (n: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

const calleeName = (call: ts.CallExpression) =>
  ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : ts.isIdentifier(call.expression) ? call.expression.text : '';

/** The tag carries its item's id as its key, so another item in the cell mounts it anew. */
const keyedByItem = (tag: ts.JsxOpeningElement | ts.JsxSelfClosingElement) =>
  tag.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === 'key' && !!a.initializer && ts.isJsxExpression(a.initializer) && /^\w+\.(id|key)$/.test(a.initializer.expression?.getText() ?? ''));

/** Plain state in every part that list rows draw, by "file Part". */
function plainRowState(): { counts: Map<string, number>; lists: number } {
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  let lists = 0;

  function followTags(node: ts.Node, file: File): void {
    walk(node, (n) => {
      if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && ts.isIdentifier(n.tagName) && !keyedByItem(n)) follow(n.tagName.text, file);
    });
  }
  function follow(name: string, from: File): void {
    if (OPENS_OVER.test(name)) return;
    const file = home(name, from);
    if (!file) return;
    const key = `${path.relative(path.resolve(APP, '../../..'), file.path).replaceAll('\\', '/')} ${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    const part = file.parts.get(name)!;
    // `export const Row = memoRow(RowView)`: the part is RowView.
    if (ts.isCallExpression(part)) for (const arg of part.arguments) if (ts.isIdentifier(arg)) follow(arg.text, file);
    walk(part, (n) => {
      if (ts.isCallExpression(n) && PLAIN_STATE.has(calleeName(n))) counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    if (file.path.startsWith(APP)) followTags(part, file);
  }

  for (const file of files) {
    const here = Object.keys(LISTS).filter((name) => file.imports.get(name) === LISTS[name]);
    if (here.length === 0) continue;
    for (const part of file.parts.values())
      walk(part, (n) => {
        if (!ts.isJsxAttribute(n) || n.name.getText() !== 'renderItem' || !n.initializer || !ts.isJsxExpression(n.initializer)) return;
        if (!here.includes(n.parent.parent.getChildAt(1).getText())) return;
        lists++;
        const value = n.initializer.expression!;
        if (!ts.isIdentifier(value)) return followTags(value, file);
        walk(part, (d) => {
          if (ts.isVariableDeclaration(d) && d.name.getText() === value.text && d.initializer) followTags(d.initializer, file);
        });
      });
  }
  return { counts, lists };
}

describe('rows of a long list', () => {
  const { counts, lists } = plainRowState();

  it('finds the lists it reads', () => {
    expect(lists).toBeGreaterThanOrEqual(8);
  });

  it('keep nothing of their item in plain state', () => {
    checkBaseline({
      name: 'recycled-rows BASELINE',
      counts,
      baseline: BASELINE,
      fix: 'The cell is reused for another item: use useRowState(id, ...) or useRowExit(id, ...) from @homeup/ui, give a part that only some rows mount key={item.id}, or keep typed text in a Map the screen holds.',
    });
  });
});
