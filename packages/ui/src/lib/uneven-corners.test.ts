// HOUP-1047 guard: a box with uneven corners never takes a plain border, which
// Android can only draw through a full-size mask, painted and uploaded again on
// every frame (ink-line.ts). It takes its line from `boxLine`, and a drop on a
// layer of its own from `boxDrop`.
//
// It reads the source of every phone screen and shared component. A style that
// has uneven corners (four different radii, or one of the shared shapes) and a
// border by hand fails, and so does a border colour laid over a style that
// already takes its line from `boxLine`. It reads one file at a time: a style
// that arrives through a prop or another file's constant is not followed.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const FOLDERS = ['packages/ui/src', 'apps/mobile/src'];
/** Android's own widgets are drawn by the launcher from pictures, not by React Native. */
const SKIP = /\.test\.tsx?$|\/widgets\/|\/test\//;
const SHAPES = /^(POP_CORNERS|POP_FIELD_CORNERS|SKETCH_SMALL_CORNERS|SKETCH_PILL_CORNERS|sketchCorners|blobCorners)$/;
const RADII = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : files(path);
    return /\.tsx?$/.test(e.name) && !SKIP.test(path) ? [path] : [];
  });
}

/** Components that may wear an uneven box of their own: a border colour in their `style` cannot replace its line. */
const WEARERS = /^(LeadingTile|Card|CardBox|ListGroup|Sticker|StatTile|Input|PopMoveSticker)$/;
/** The hooks and builders whose styles may hold a `boxLine`. */
const BUILT = /^(useSketchBox|useSketchSmall|useSketchControl|stickerStyle|boxLine)$/;
const BORDER = /^border(Top|Right|Bottom|Left)?Color$/;

/** What a file must name to hold a wrong style at all. Only those files are parsed, so the scan stays quick on a busy runner. */
const SHAPED = /CORNERS\b|sketchCorners|blobCorners|borderTopLeftRadius|\.shape\b/;
const TAKES_A_LINE = /useSketch(Box|Small|Control)|stickerStyle|boxLine|<(LeadingTile|Card|CardBox|ListGroup|Sticker|StatTile|Input|PopMoveSticker)\b/;
const mayBeWrong = (code: string) => SHAPED.test(code) || (TAKES_A_LINE.test(code) && /border(Top|Right|Bottom|Left)?Color|<TextInput/.test(code));

interface Look {
  /** It has uneven corners. */
  shaped: boolean;
  /** It paints a border by hand. */
  border: boolean;
  /** It has a hard shadow. */
  shadow: boolean;
  /** It has a fill or a line of its own, so its shadow is not a layer apart. */
  face: boolean;
  /** Its line comes from `boxLine`. */
  built: boolean;
}

/** Lines where one style holds uneven corners and paints a border, or a drop on a layer of its own, by hand. */
export function handDrawnOnUnevenCorners(code: string, name = 'x.tsx'): number[] {
  const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = new Set<number>();
  const mark = (node: ts.Node) => found.add(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
  const shapes = new Set<string>();
  const bare = (e: ts.Expression): ts.Expression =>
    ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isNonNullExpression(e) ? bare(e.expression) : e;

  const NOTHING: Look = { shaped: false, border: false, shadow: false, face: false, built: false };
  const both = (a: Look, b: Look): Look => ({ shaped: a.shaped || b.shaped, border: a.border || b.border, shadow: a.shadow || b.shadow, face: a.face || b.face, built: a.built || b.built });
  const distinct = (looks: Look[]) => [...new Map(looks.map((l) => [JSON.stringify(l), l])).values()];
  const layered = (parts: Look[][]) => parts.reduce((so, part) => distinct(so.flatMap((a) => part.map((b) => both(a, b)))), [NOTHING]);

  /** Every look a style can have: a choice (`a ? b : c`) gives one for each side. */
  const looksOf = (raw: ts.Expression): Look[] => {
    const e = bare(raw);
    if (ts.isIdentifier(e)) return [{ ...NOTHING, shaped: SHAPES.test(e.text) || shapes.has(e.text) }];
    if (ts.isPropertyAccessExpression(e)) return [{ ...NOTHING, shaped: e.name.text === 'shape' }];
    if (ts.isCallExpression(e)) {
      const called = e.expression.getText(source);
      // A sticker is a pill unless its shape says otherwise.
      const built = BUILT.test(called) && (called !== 'stickerStyle' || /\bshape\b(?!: *['\d])/.test(e.arguments[0]?.getText(source) ?? ''));
      return [{ ...NOTHING, shaped: SHAPES.test(called), built, face: built || called === 'stickerStyle' }];
    }
    if (ts.isConditionalExpression(e)) return distinct([...looksOf(e.whenTrue), ...looksOf(e.whenFalse)]);
    if (ts.isBinaryExpression(e)) return distinct([NOTHING, ...looksOf(e.right)]);
    if (ts.isArrayLiteralExpression(e)) return layered(e.elements.map((part) => looksOf(ts.isSpreadElement(part) ? part.expression : part)));
    if (!ts.isObjectLiteralExpression(e)) return [NOTHING];
    const own = { ...NOTHING };
    const values = new Map<string, string>();
    for (const p of e.properties) {
      if (ts.isPropertyAssignment(p)) values.set(p.name.getText(source), p.initializer.getText(source));
      if (ts.isShorthandPropertyAssignment(p)) values.set(p.name.text, p.name.text);
    }
    const radii = RADII.map((key) => values.get(key) ?? values.get('borderRadius'));
    own.shaped = radii.every((r) => r !== undefined && /^[\d.]+$/.test(r)) && new Set(radii).size > 1;
    for (const [key, value] of values) {
      if (BORDER.test(key) && value !== "'transparent'") own.border = own.face = true;
      if (key === 'backgroundColor') own.face = true;
      if (key === 'boxShadow' && value !== "'none'") own.shadow = true;
    }
    return layered([[own], ...e.properties.filter(ts.isSpreadAssignment).map((p) => looksOf(p.expression))]);
  };
  const some = (e: ts.Expression, test: (look: Look) => boolean) => looksOf(e).some(test);
  const isStyle = (node: ts.Node): node is ts.Expression => ts.isObjectLiteralExpression(node) || ts.isArrayLiteralExpression(node);
  const attribute = (node: ts.JsxOpeningLikeElement, key: string) =>
    node.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(source) === key)?.initializer;

  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isObjectLiteralExpression(bare(node.initializer)) && some(node.initializer, (l) => l.shaped))
      shapes.add(node.name.text);
    ts.forEachChild(node, collect);
  };
  collect(source);

  const visit = (node: ts.Node, inStyle: boolean) => {
    if (isStyle(node)) {
      const bad = some(node, (l) => (l.border && (l.shaped || l.built)) || (l.shaped && l.shadow && !l.face));
      // The outermost style that is wrong is the one to name.
      if (bad && !inStyle) mark(node);
      inStyle ||= bad;
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const given = attribute(node, 'style');
      const style = given && ts.isJsxExpression(given) && given.expression ? given.expression : null;
      const classes = attribute(node, 'className')?.getText(source) ?? '';
      // `bordered={false}`: a ListGroup with no box of its own.
      const unframed = attribute(node, 'bordered')?.getText(source) === '{false}';
      // Android draws no outline on a text field: only `Input` turns the line back into a border (fieldLine).
      if (style && node.tagName.getText(source) === 'TextInput' && some(style, (l) => l.built)) mark(node);
      if (style && !unframed && some(style, (l) => l.border) && WEARERS.test(node.tagName.getText(source))) mark(node);
      if (style && !classes.includes('?') && some(style, (l) => l.shaped && !l.built) && /(?<![\w-])border(?!-(?:0|transparent|dashed)\b)(?:-[\w[\]./]+)?(?![\w-])/.test(classes)) mark(node);
    }
    ts.forEachChild(node, (child) => visit(child, inStyle));
  };
  visit(source, false);
  return [...found];
}

describe('uneven corners', () => {
  it('finds a border drawn by hand on them', () => {
    const uneven = 'borderTopLeftRadius: 22, borderTopRightRadius: 26, borderBottomRightRadius: 20, borderBottomLeftRadius: 28';
    expect(handDrawnOnUnevenCorners(`const a = { ${uneven}, borderWidth: 2, borderColor: ink };`)).toEqual([1]);
    expect(handDrawnOnUnevenCorners(`const a = { ...POP_CORNERS, borderWidth: 2, borderColor: ink };`)).toEqual([1]);
    expect(handDrawnOnUnevenCorners(`const a = [FILL, POP_CORNERS, { borderColor: ink }];`)).toEqual([1]);
    expect(handDrawnOnUnevenCorners(`const a = { ...sketchCorners(seed), borderColor: ink };`)).toEqual([1]);
    expect(handDrawnOnUnevenCorners(`const a = { ...boxLine(2, ink, POP_CORNERS), backgroundColor: fill };`)).toEqual([]);
    expect(handDrawnOnUnevenCorners(`const a = { borderRadius: 16, borderColor: ink };`)).toEqual([]);
    expect(handDrawnOnUnevenCorners(`const a = { ${uneven}, backgroundColor: fill };`)).toEqual([]);
  });

  it('finds it however the style is put together', () => {
    const bad = [
      `const a = [s.shape, { borderColor: ink }];`,
      `const a = [sketchCorners(seed), { borderColor: ink }];`,
      `const BLOB = { borderTopLeftRadius: 1, borderTopRightRadius: 2, borderBottomRightRadius: 3, borderBottomLeftRadius: 4 } as const; const a = [BLOB, { borderColor: ink }];`,
      `const a = { ...POP_CORNERS, borderColor };`,
      `const a = { ...POP_CORNERS, borderTopColor: ink };`,
      `const a = { ...POP_CORNERS, ...(on ? { borderColor: ink } : null) };`,
      `const a = <TextInput style={[useSketchControl(), { minHeight: 44 }]} />;`,
      `const a = <View className="p-2 border-2 border-border" style={POP_CORNERS} />;`,
      `const a = [useSketchSmall(), { borderColor: ink }];`,
      `const a = [stickerStyle({ shape: blobCorners(1) }, look), on && { borderColor: ink }];`,
      `const a = <LeadingTile style={inBar && !pop ? { borderColor: ink } : undefined} />;`,
      `const a = <LeadingTile style={{ borderWidth: 1.5, borderColor: ink }} />;`,
      `const a = <View style={[FILL, POP_CORNERS, { boxShadow: drop }]} />;`,
    ];
    for (const code of bad) {
      expect(handDrawnOnUnevenCorners(code), code).toEqual([1]);
      expect(mayBeWrong(code), code).toBe(true);
    }
    const good = [
      `const a = { ...POP_CORNERS, backgroundColor: fill, boxShadow: drop };`,
      `const a = <View className="border-0 border-transparent p-2" style={POP_CORNERS} />;`,
      `const a = [base, pop ? stickerStyle({ fill, shape: blobCorners(1) }, look) : { borderWidth: 1, borderColor: c }];`,
      `const a = [stickerStyle({ fill, shape: 'pill' }, look), { borderColor: c }];`,
      `const a = <View className={pop ? 'p-2' : 'p-2 border border-border'} style={pop ? POP_CORNERS : undefined} />;`,
      `const a = <ListGroup bordered={false} style={{ borderColor: ink }} />;`,
      `const a = [boxLine(2, ink, s.shape), { backgroundColor: fill }];`,
      `const a = <LeadingTile line={{ width: 1.5, color: ink }} style={{ backgroundColor: 'transparent' }} />;`,
    ];
    for (const code of good) expect(handDrawnOnUnevenCorners(code), code).toEqual([]);
  });

  it('take their line from boxLine and their drop from boxDrop on every phone screen and shared component', () => {
    const found = FOLDERS.flatMap((folder) =>
      files(join(root, folder)).flatMap((path) => {
        const code = readFileSync(path, 'utf8');
        return mayBeWrong(code) ? handDrawnOnUnevenCorners(code, path).map((line) => `${relative(root, path)}:${line}`) : [];
      })
    );
    expect(found, 'use boxLine(width, colour, corners) or boxDrop(drop, corners) from packages/ui/src/lib/ink-line.ts').toEqual([]);
  });
});
