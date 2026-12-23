// An icon never carries a turn of its own. react-native-svg applies a transform
// on the root Svg twice (on the view, and inside it around the top left corner),
// so a turned icon draws outside its box and is gone on the phone: the open
// "Last year" row on Occasions had no arrow. A fold uses FoldChevron, which swaps
// the glyph. Anything else turns a View around the icon.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const ROOT = join(__dirname, '../../../..');
const files = ['packages/ui/src', 'apps/mobile/src'].flatMap((dir) =>
  (readdirSync(join(ROOT, dir), { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('.test.')).map((f) => join(dir, f)),
);

/** The icon names a file imports from the shared icon module. */
function iconsOf(source: string): string[] {
  return [...source.matchAll(/import \{([^}]*)\} from '(?:@homeup\/ui\/src\/icons|\.\.?\/(?:\.\.\/)*icons)'/g)]
    .flatMap((m) => m[1].split(','))
    .map((n) => n.trim())
    .filter((n) => n && !n.startsWith('type '))
    .map((n) => n.split(' as ').pop()!.trim());
}

export function turnedIcons(source: string): string[] {
  return iconsOf(source).filter((name) => new RegExp(`<${name}\\b(?:(?!/>)[\\s\\S])*?(?:rotateZ?:|['"\\s]-?rotate-)`).test(source));
}

it('finds an icon that turns itself, by style and by class', () => {
  const from = "import { ChevronDown, X } from '@homeup/ui/src/icons';";
  expect(turnedIcons(`${from} <ChevronDown size={16} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />`)).toEqual(['ChevronDown']);
  expect(turnedIcons(`${from} <ChevronDown className={cn('x', open && 'rotate-90')} />`)).toEqual(['ChevronDown']);
  expect(turnedIcons(`${from} <View style={{ transform: [{ rotate: '90deg' }] }}><X size={16} /></View>`)).toEqual([]);
});

it('no icon on the phone turns itself', () => {
  const found = files.flatMap((file) => turnedIcons(readFileSync(join(ROOT, file), 'utf8')).map((name) => `${file}: ${name}`));
  expect(found, 'use FoldChevron (packages/ui), or turn a View around the icon').toEqual([]);
});
