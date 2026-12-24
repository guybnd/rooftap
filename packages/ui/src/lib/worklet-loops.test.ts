// Hermes gives a loop one set of variables for all its rounds. The app's own code is compiled around that,
// a worklet's is not: a function made in a loop there sees what the last round left, not its own round.
// Every slide stopped short of its end for this (HOUP-1130). Use `forEach` or `map` instead.
// Which functions end up as worklets is hard to tell from the code, so the rule holds for every function in
// a file that has worklets at all.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** Files that can hold a worklet. */
const HAS_WORKLETS = /worklet|reanimated|gesture-handler/;
/** A function that such a call runs before the round is over sees its own round. */
const AT_ONCE = /^(every|filter|find|findIndex|findLast|flatMap|forEach|map|reduce|some|sort)$/;

const isLoop = (node: ts.Node) => ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node);

const runsAtOnce = (node: ts.Node) => ts.isCallExpression(node.parent) && ts.isPropertyAccessExpression(node.parent.expression) && AT_ONCE.test(node.parent.expression.name.text);
/** A name after a dot or before a colon is no variable. */
const isLabel = (node: ts.Identifier) => (ts.isPropertyAccessExpression(node.parent) || ts.isPropertyAssignment(node.parent)) && node.parent.name === node;

/** Lines where a loop makes a function that uses a variable of the round. */
export function sharedRounds(code: string): number[] {
  if (!HAS_WORKLETS.test(code)) return [];
  const file = ts.createSourceFile('a.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const visit = (node: ts.Node, round: ReadonlySet<string>) => {
    let names = round;
    if (ts.isFunctionLike(node) && !runsAtOnce(node)) {
      const uses = (at: ts.Node): boolean => (ts.isIdentifier(at) && round.has(at.text) && !isLabel(at)) || !!ts.forEachChild(at, (child) => uses(child) || undefined);
      if (uses(node)) lines.push(file.getLineAndCharacterOfPosition(node.getStart()).line + 1);
      names = new Set();
    } else if (isLoop(node)) {
      const own = new Set(round);
      const collect = (at: ts.Node) => {
        if (ts.isFunctionLike(at)) return;
        if (ts.isVariableDeclaration(at)) at.name.getText().match(/[\w$]+/g)?.forEach((name) => own.add(name));
        ts.forEachChild(at, collect);
      };
      ts.forEachChild(node, collect);
      names = own;
    }
    ts.forEachChild(node, (child) => visit(child, names));
  };
  visit(file, new Set());
  return lines;
}

describe('a file with worklets', () => {
  it('is caught when a loop makes a function in it', () => {
    const loop = 'for (const move of moves) {\n const frame = move.onFrame;\n move.onFrame = () => frame();\n}';
    expect(sharedRounds(`const land = (moves) => {\n'worklet';\n${loop}\n};`)).toEqual([5]);
    expect(sharedRounds(`import 'react-native-reanimated';\nuseAnimatedScrollHandler({ onScroll: () => {\n${loop}\n} });`)).toEqual([5]);
    expect(sharedRounds(`const land = (moves) => {\n${loop}\n};`)).toEqual([]);
    expect(sharedRounds("'worklet';\nmoves.forEach((move) => {\n const frame = move.onFrame;\n move.onFrame = () => frame();\n});")).toEqual([]);
    expect(sharedRounds("'worklet';\nfor (const id of ids) {\n rows.find((row) => row.id === id);\n later(() => row.id);\n}")).toEqual([]);
  });

  it('makes no function in a loop, anywhere in the app', () => {
    const root = path.resolve(__dirname, '../../../..');
    const seen: string[] = [];
    for (const dir of ['packages/core/src', 'packages/ui/src', 'apps/mobile/src']) {
      for (const name of readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })) {
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        for (const line of sharedRounds(readFileSync(path.join(root, dir, name), 'utf8'))) seen.push(`${dir}/${name}:${line}`);
      }
    }
    expect(seen).toEqual([]);
  });
});
