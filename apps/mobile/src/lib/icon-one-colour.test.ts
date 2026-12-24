// An icon's colour class wins over its `color` prop (NativeWind writes the class into the prop), so an icon that
// has both never shows the colour asked for: at night it stayed pale on a bright sticker (HOUP-1206).
// Give an icon one or the other: className={ink ? undefined : 'text-foreground'} color={ink}.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../../..');

const files = ['apps/mobile/src', 'packages/ui/src'].flatMap((dir) =>
  (readdirSync(path.join(ROOT, dir), { recursive: true }) as string[])
    .map((f) => `${dir}/${f.replaceAll('\\', '/')}`)
    .filter((f) => f.endsWith('.tsx') && !f.includes('.test.') && !f.includes('/src/test/')),
);

/** The classes an element always wears: a plain string, or the plain strings handed to cn(). */
function fixedClasses(attr: ts.JsxAttribute | undefined): string {
  const init = attr?.initializer;
  if (!init) return '';
  if (ts.isStringLiteral(init)) return init.text;
  const value = ts.isJsxExpression(init) ? init.expression : undefined;
  if (!value) return '';
  if (ts.isStringLiteralLike(value)) return value.text;
  if (ts.isCallExpression(value) && value.expression.getText() === 'cn') return value.arguments.filter(ts.isStringLiteralLike).map((a) => a.text).join(' ');
  return '';
}

it('no icon has both a colour class and a color prop', () => {
  let icons = 0;
  const both: string[] = [];
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(path.join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const attr = (name: string) => node.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name);
        if (attr('size') && attr('className')) {
          icons += 1;
          if (attr('color') && /(^|\s)text-/.test(fixedClasses(attr('className')))) {
            both.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  expect(icons).toBeGreaterThan(100);
  expect(both, "className={ink ? undefined : 'text-...'} color={ink}").toEqual([]);
});
