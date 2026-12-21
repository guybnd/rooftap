// HOUP-1020: an icon draws as one <Path> per paint, not one native view per shape.
// On Android every react-native-svg shape is its own native view, so a three-shape
// icon was four views. patches/lucide-react-native+<version>.patch adds one-path.js
// and makes createLucideIcon draw through it; this guards both.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

vi.mock('nativewind', () => ({ cssInterop: () => {} }));
vi.mock('react-native-svg', () => {
  const tag = (name: string) => name;
  return {
    Svg: tag('Svg'),
    Path: tag('Path'),
    Circle: tag('Circle'),
    Ellipse: tag('Ellipse'),
    Rect: tag('Rect'),
    Line: tag('Line'),
    Polyline: tag('Polyline'),
    Polygon: tag('Polygon'),
  };
});

const require = createRequire(import.meta.url);
const pkgDir = require.resolve('lucide-react-native/package.json').replace(/package\.json$/, '');
const { onePath, ownPath } = (await import(`${pkgDir}dist/esm/one-path.js`)) as {
  onePath: (nodes: [string, Record<string, unknown>][]) => { d: string; attrs: Record<string, unknown> }[] | null;
  ownPath: (d: string) => string;
};

describe('onePath', () => {
  it('merges shapes with the same paint into one path, in order', () => {
    const paths = onePath([
      ['circle', { cx: 12, cy: 12, r: 10, key: 'a' }],
      ['line', { x1: 12, y1: 8, x2: 12, y2: 12, key: 'b' }],
      ['path', { d: 'm9 9 3 3', key: 'c' }],
    ]);
    expect(paths).toEqual([
      { d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0ZM12 8L12 12M9 9l3 3', attrs: {} },
    ]);
  });

  it('keeps a shape with its own fill in its own path', () => {
    const paths = onePath([
      ['path', { d: 'M1 1h2', key: 'a' }],
      ['circle', { cx: 5, cy: 5, r: 1, fill: 'currentColor', key: 'b' }],
      ['path', { d: 'M3 3h2', key: 'c' }],
    ]);
    expect(paths?.map((p) => p.attrs)).toEqual([{}, { fill: 'currentColor' }, {}]);
  });

  it('draws rects with clamped corners and polygons closed', () => {
    expect(onePath([['rect', { x: 2, y: 4, width: 20, height: 6, rx: 4 }]])?.[0].d).toBe(
      'M6 4h12a4 3 0 0 1 4 3v0a4 3 0 0 1 -4 3h-12a4 3 0 0 1 -4 -3v0a4 3 0 0 1 4 -3Z',
    );
    expect(onePath([['rect', { x: 1, y: 1, width: 2, height: 3 }]])?.[0].d).toBe('M1 1h2v3h-2Z');
    expect(onePath([['polygon', { points: '1,2 3,4 5,6' }]])?.[0].d).toBe('M1 2L3 4L5 6Z');
  });

  it('turns a leading relative move absolute, keeping its implicit line-tos relative', () => {
    expect(ownPath('m9 9 3 3')).toBe('M9 9l3 3');
    expect(ownPath('m9 9h2')).toBe('M9 9h2');
    expect(ownPath('M9 9 3 3')).toBe('M9 9 3 3');
    expect(ownPath('m14.305 16.53.923-.382')).toBe('M14.305 16.53l.923-.382');
    expect(ownPath('m.5-1h2')).toBe('M.5 -1h2');
    expect(ownPath('m-1.5.5 2 2')).toBe('M-1.5 .5l2 2');
    expect(ownPath('m1,2,3,4')).toBe('M1 2l3,4');
  });

  it('follows SVG for empty shapes, negative radii and compact points', () => {
    expect(onePath([['circle', { cx: 1, cy: 1, r: 0 }], ['line', { x1: 0, y1: 0, x2: 1, y2: 1 }]])).toEqual([
      { d: 'M0 0L1 1', attrs: {} },
    ]);
    expect(onePath([['rect', { x: 0, y: 0, width: 0, height: 3 }]])).toEqual([]);
    expect(onePath([['rect', { x: 0, y: 0, width: 4, height: 4, rx: -1, ry: 1 }]])?.[0].d).toBe(
      'M1 0h2a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1Z',
    );
    expect(onePath([['polyline', { points: '1-2 3.5.5' }]])?.[0].d).toBe('M1 -2L3.5 0.5');
  });

  it('gives up on a shape it does not know, so the icon draws its nodes as they are', () => {
    expect(onePath([['text', { x: 1 }]])).toBeNull();
  });
});

describe('every phone icon', () => {
  it('runs the installed lucide version the patch was made for', () => {
    const version = (require('lucide-react-native/package.json') as { version: string }).version;
    const patches = readdirSync(new URL('../../../../patches/', import.meta.url)).filter((f) =>
      f.startsWith('lucide-react-native+'),
    );
    expect(patches).toEqual([`lucide-react-native+${version}.patch`]);
    expect(readFileSync(`${pkgDir}dist/esm/createLucideIcon.js`, 'utf8')).toContain('onePath(iconNode)');
  });

  it('draws only paths, one per paint', async () => {
    // The icon modules the phone loads, resolved as babel-plugin-lucide-imports does.
    const barrel = readFileSync(`${pkgDir}dist/esm/lucide-react-native.js`, 'utf8');
    const files = new Map<string, string>();
    for (const [, specs, file] of barrel.matchAll(/export \{([^}]*)\} from '\.\/([^']+)';/g)) {
      for (const spec of specs.split(',')) {
        const m = /^\s*default as (\w+)\s*$/.exec(spec);
        if (m) files.set(m[1], file);
      }
    }
    const used = [...readFileSync(new URL('./lucide.ts', import.meta.url), 'utf8').matchAll(/(\w+) as \w+Glyph/g)].map(
      (m) => m[1],
    );
    expect(used.length).toBeGreaterThan(100);
    let shapes = 0;
    let paths = 0;
    let filled = 0;
    for (const name of used) {
      const file = files.get(name);
      expect(file, name).toBeTruthy();
      const source = readFileSync(`${pkgDir}dist/esm/${file}`, 'utf8');
      const glyph = ((await import(`${pkgDir}dist/esm/${file}`)) as {
        default: { render: (p: object, r: null) => { props: { children: ({ type: string } | undefined)[] } } };
      }).default;
      const kids = glyph.render({}, null).props.children.filter((k) => k != null);
      expect(
        kids.every((k) => k.type === 'Path'),
        name,
      ).toBe(true);
      const fills = new Set([...source.matchAll(/fill: "([^"]+)"/g)].map((m) => m[1])).size;
      expect(kids.length, name).toBeLessThanOrEqual(1 + 2 * fills);
      // A fill on the whole icon draws the nodes one by one (merged subpaths could cancel by winding).
      const whole = glyph.render({ fill: 'currentColor' }, null).props.children.filter((k) => k != null);
      const nodes = [...source.matchAll(/\[\s*"(path|circle|ellipse|rect|line|polyline|polygon)",/g)].length;
      expect(whole.length, name).toBe(nodes);
      filled += whole.length;
      shapes += [...source.matchAll(/\[\s*"(path|circle|ellipse|rect|line|polyline|polygon)",/g)].length;
      paths += kids.length;
    }
    console.info(`HOUP-1020: ${used.length} icons, ${shapes} shapes -> ${paths} paths`);
    expect(filled).toBe(shapes);
    // Every merge that holds today; a regression in the merging shows here first.
    expect(paths).toBeLessThanOrEqual(used.length + 4);
  }, 30_000);
});
