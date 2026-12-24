// Animated styles move things with transforms and opacity, not layout props
// (HOUP-992). On Android a height, width, left, top, margin or padding in a
// useAnimatedStyle cannot take Reanimated's props-only path: every frame it
// changes commits the shadow tree and lays out the whole screen again. Pop's
// header ground animated its height on every scroll frame of a fold, so a
// scroll re-laid out all of Home. Slide a full-size view with translateX or
// translateY instead, and clip it with a counter-moved child for a reveal.
//
// The scan counts layout keys inside each
// useAnimatedStyle(...) and useAnimatedProps(...) call, so a key of a plain
// object passed to a helper counts too. A shorthand (`{ height }`) or a helper
// that builds the keys out of sight is not seen: review catches those. BASELINE holds what
// was left on 2026-12-20: moves that must push the content below them (the
// Now card stack's height during a card step, a lift's gap), a size that
// changes only on a layout, and the sky band box whose outline must keep its
// width (a look question). It only shrinks; a stale entry only warns
// (scripts/guard-baseline.mjs), so merge order cannot break main.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

const BASELINE: Record<string, number> = {
  'apps/mobile/src/components/nav/pop-tab-sweep.tsx': 2,
  'apps/mobile/src/features/assistant/voice-input.tsx': 1,
  'apps/mobile/src/features/occasions/idea-card.tsx': 1,
  'packages/ui/src/components/bottom-sheet.tsx': 6,
  'packages/ui/src/components/drop-in.tsx': 1,
  'packages/ui/src/components/item-form-sheet.tsx': 1,
  'packages/ui/src/components/list-item.tsx': 1,
  'packages/ui/src/components/now-card-stack.tsx': 3,
  'packages/ui/src/components/now-card.tsx': 1,
  'packages/ui/src/components/pop-lift.tsx': 1,
  'packages/ui/src/components/pop-marker.tsx': 1,
  'packages/ui/src/components/pop-row-leave.tsx': 3,
  'packages/ui/src/components/pop-shrink-header.tsx': 3,
  'packages/ui/src/components/slide-to-complete.tsx': 1,
  'packages/ui/src/components/spectrum-edge.tsx': 4,
  'packages/ui/src/primitives/hold-fill-overlay.tsx': 2,
};

const LAYOUT_NAMES = 'width|height|left|top|right|bottom|minHeight|maxHeight|minWidth|maxWidth|margin\\w*|padding\\w*|flex\\w*';
// A key with a value (`height: h`). A shorthand (`{ height }`) reads the same
// as a name in a deps array, so it is left to review.
const LAYOUT_KEY = new RegExp(`(?<![\\w.])(${LAYOUT_NAMES})\\s*:`, 'g');
const ANIMATED = ['useAnimatedStyle(', 'useAnimatedProps('];

function sourceFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
  return [...new Set(out.split('\n'))].filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes('/src/test/'));
}

/** The layout keys written inside every useAnimatedStyle(...) and useAnimatedProps(...) call of a file. */
export function animatedLayoutKeys(text: string): number {
  let n = 0;
  for (const call of ANIMATED) n += keysIn(text, call);
  return n;
}

function keysIn(text: string, call: string): number {
  let n = 0;
  let i = 0;
  while ((i = text.indexOf(call, i)) >= 0) {
    let depth = 0;
    let j = i + call.length - 1;
    for (; j < text.length; j++) {
      if (text[j] === '(') depth++;
      else if (text[j] === ')' && --depth === 0) break;
    }
    n += (text.slice(i, j).match(LAYOUT_KEY) ?? []).length;
    i = j;
  }
  return n;
}

describe('animated styles move with transforms', () => {
  const counts = new Map<string, number>();
  const native: string[] = [];
  for (const file of sourceFiles()) {
    let text: string;
    try {
      text = readFileSync(path.join(repoRoot, file), 'utf8');
    } catch {
      continue; // deleted in the working tree
    }
    if (/\bLayoutAnimation\.\w+\(/.test(text)) native.push(file);
    const n = animatedLayoutKeys(text);
    if (n > 0) counts.set(file, n);
  }

  it('adds no layout prop to an animated style', () => {
    checkBaseline({ name: 'animated-layout BASELINE', counts, baseline: BASELINE, fix: 'Move it with translateX/translateY or scale, or clip a full-size view and slide it' });
  });

  // React Native's LayoutAnimation does nothing on Android in the new architecture (its enableLayoutAnimationsOnAndroid
  // flag is off), so the Documents list jumped where the code said it slid (HOUP-1129).
  // A list slides with `useListReflow` (apps/mobile/src/components/list-reflow.tsx).
  it('never counts on LayoutAnimation', () => {
    expect(native).toEqual([]);
  });
});
