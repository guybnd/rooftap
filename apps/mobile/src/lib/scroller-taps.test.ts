// While the keyboard is up, a scroller's default eats the first tap inside it:
// the tap only closes the keyboard, and the button under it does nothing
// (HOUP-323). Every scroller says `keyboardShouldPersistTaps`, also one with no
// field of its own: the field may be in a part it draws, or around it. A tap on
// nothing still closes the keyboard. Shared scrollers (PageScroll, SectionScreen,
// BottomSheetScrollView) say it once, so what is built on them needs nothing.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../../..');
const SCROLLERS = new Set(['ScrollView', 'KeyboardAwareScrollView', 'FlatList', 'SectionList', 'FlashList', 'Animated.ScrollView', 'Animated.FlatList']);

const files = ['apps/mobile/src', 'packages/ui/src'].flatMap((dir) =>
  (readdirSync(path.join(ROOT, dir), { recursive: true }) as string[])
    .map((f) => `${dir}/${f.replaceAll('\\', '/')}`)
    .filter((f) => f.endsWith('.tsx') && !f.includes('.test.') && !f.includes('/src/test/')),
);

it('every scroller lets the first tap through while the keyboard is up', () => {
  let seen = 0;
  const missing: string[] = [];
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(path.join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && SCROLLERS.has(node.tagName.getText())) {
        seen += 1;
        const says = node.attributes.properties.some((p) => ts.isJsxAttribute(p) && p.name.getText() === 'keyboardShouldPersistTaps');
        if (!says) missing.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  expect(seen).toBeGreaterThan(30);
  expect(missing, 'add keyboardShouldPersistTaps="handled"').toEqual([]);
});
