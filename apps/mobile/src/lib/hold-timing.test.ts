// A hold must be timed on the UI thread when the same press does heavy work at press-in.
// Pressable's onLongPress is a JS timer started at press-in: if the press-in's work keeps the JS thread
// busy past the finger's lift, the timer runs first and a quick tap opens the hold's sheet (Guy's phone,
// Dec 21: tab taps opened the tab picker). Such a press uses HoldGesture from @homeup/ui instead.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const roots = [path.resolve(__dirname, '..'), path.resolve(__dirname, '../../../../packages/ui/src')];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'node_modules' ? [] : files(full);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [full] : [];
  });
}

/** Each pressable opening tag (`<Pressable>`, `<AnimatedPressable>`, `<ListItem>` ...): from the tag to the first line that closes it. */
function pressableTags(src: string): string[] {
  const tags: string[] = [];
  const re = /<(?:\w*Pressable|ListItem)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const rest = src.slice(m.index);
    const end = rest.search(/\n\s*(\/?>)\s*\n/);
    tags.push(end < 0 ? rest.slice(0, 2000) : rest.slice(0, end));
  }
  return tags;
}

// Press-ins that only note the time and start the hold's fill: light, so their JS-timed hold is safe.
const LIGHT_PRESS_IN = ['apps/mobile/src/components/documents/document-row.tsx'];

describe('hold timing', () => {
  // `onPressIn={holdFill.start}` only starts the hold's own fill, which is light, so it may stay on a JS timer.
  it('no Pressable pairs press-in work with a JS-timed long press', () => {
    const offenders = roots.flatMap(files).filter((file) =>
      pressableTags(readFileSync(file, 'utf8')).some((tag) => /\bonPressIn=(?!\{holdFill\.start\})/.test(tag) && /\bonLongPress=/.test(tag)),
    );
    const rel = offenders.map((f) => path.relative(path.resolve(__dirname, '../../../..'), f).split(path.sep).join('/'));
    expect(rel.filter((f) => !LIGHT_PRESS_IN.includes(f))).toEqual([]);
  });

  it('the tab bar times its slot-picker hold on the UI thread', () => {
    const bar = readFileSync(path.resolve(__dirname, '../components/nav/primary-tab-bar.tsx'), 'utf8');
    expect(bar).toContain('<HoldGesture');
    expect(bar).not.toMatch(/\bonLongPress=|\bdelayLongPress=/);
  });

  it('a card in the Documents list leaves the finger\'s hold to the list', () => {
    for (const card of ['folder-card', 'pin-tile']) {
      const src = readFileSync(path.resolve(__dirname, `../../../../packages/ui/src/components/${card}.tsx`), 'utf8');
      expect(src, card).not.toMatch(/\bonLongPress=|\bdelayLongPress=/);
    }
  });

  it('a sticker that sinks away from the finger does not end its hold', () => {
    const hold = readFileSync(path.resolve(__dirname, '../../../../packages/ui/src/components/hold-gesture.tsx'), 'utf8');
    expect(hold).toContain('.shouldCancelWhenOutside(false)');
  });
});
