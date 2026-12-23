// HOUP-1046 guard: an animated style wakes only for the shared values it read,
// and sends its style only when what is in it changed.
//
// Both live once, in patches/react-native-reanimated, below every animation in
// the app. Without them one moving value re-ran every style that could reach it
// (Home's card stack: 50 to 60 styles for each touch), and each run sent its
// `transformOrigin` again, because a new array never equals the last one, which
// made Android commit the whole view tree. On a Pixel 8 that was most of the
// 9 ms a finger move cost.
//
// This runs Reanimated's own source (what Metro bundles for the phone), so it
// fails if a version bump drops the patch or changes what it does.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const src = join(dirname(require.resolve('react-native-reanimated/package.json')), 'src');

/** Runs one of Reanimated's source files with its imports given by hand, and returns the named functions. */
function load(file, names, given) {
  const code = readFileSync(join(src, file), 'utf8')
    .replace(/^import[\s\S]*?from\s+'[^']+';$/gm, '')
    .replace(/^export (?=(async )?(function|const|let|interface|type))/gm, '');
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  return new Function(...Object.keys(given), `${js}\nreturn { ${names.join(', ')} };`)(...Object.values(given));
}

const isSharedValue = (v) => v?._isReanimatedSharedValue === true;

/** Reanimated's UI side: its mapper registry and shared values, with frames run by hand. */
function uiRuntime() {
  const queued = [];
  const env = { requestAnimationFrameFinalizer: (fn) => queued.push(fn) };
  const { mutableHostDecorator } = load('mutables.ts', ['mutableHostDecorator'], {
    global: env,
    getStaticFeatureFlag: () => false,
    IS_JEST: false,
    SHOULD_BE_USE_WEB: false,
    valueSetter: (m, v, force) => {
      if (m._value !== v || force) m._value = v;
    },
  });
  const { createMapperRegistry } = load('mappers.ts', ['createMapperRegistry'], {
    global: env,
    globalThis: env,
    IS_JEST: false,
    SHOULD_BE_USE_WEB: false,
    isSharedValue,
  });
  const registry = createMapperRegistry();
  let id = 0;
  return {
    value: (initial) => mutableHostDecorator({ value: initial }),
    mapper: (fn, inputs, outputs) => {
      registry.start(++id, fn, inputs, outputs);
      return id;
    },
    stop: (mapper) => registry.stop(mapper),
    run: () => env.__mapperRun(),
    frame: () => queued.splice(0).forEach((fn) => fn()),
  };
}

describe('Reanimated wakes a style only for what it read', () => {
  it('leaves a style asleep when a value it holds but never read moves', () => {
    const ui = uiRuntime();
    const deck = { pos: ui.value(0), dragX: ui.value(0), flights: [{ x: ui.value(0) }] };
    let runs = 0;
    ui.mapper(() => void (deck.pos.value, runs++), [deck]);
    ui.frame();
    expect(runs).toBe(1);
    deck.dragX.value = 5;
    deck.flights[0].x.value = 5;
    ui.frame();
    expect(runs).toBe(1);
    deck.pos.value = 1;
    ui.frame();
    expect(runs).toBe(2);
  });

  it('follows a branch: a value read only in one state wakes the style in that state', () => {
    const ui = uiRuntime();
    const held = ui.value(false);
    const dragX = ui.value(0);
    const seen = [];
    ui.mapper(() => seen.push(held.value ? dragX.value : 'rest'), [held, dragX]);
    ui.frame();
    dragX.value = 1;
    ui.frame();
    held.value = true;
    ui.frame();
    dragX.value = 2;
    ui.frame();
    held.value = false;
    ui.frame();
    dragX.value = 3;
    ui.frame();
    expect(seen).toEqual(['rest', 1, 2, 'rest']);
  });

  it('keeps a chain of derived values in step within one frame', () => {
    const ui = uiRuntime();
    const a = ui.value(1);
    const twice = ui.value(0);
    const seen = [];
    ui.mapper(() => seen.push(twice.value), [twice]);
    ui.mapper(() => (twice.value = a.value * 2), [a], [twice]);
    ui.frame();
    a.value = 4;
    ui.frame();
    expect(seen).toEqual([2, 8]);
  });

  it('wakes again for a value written during its own run, and after a run that threw', () => {
    const ui = uiRuntime();
    const a = ui.value(0);
    let runs = 0;
    ui.mapper(() => {
      runs++;
      if (a.value === 1) a.value = 2;
    }, [a]);
    ui.frame();
    a.value = 1;
    ui.frame();
    ui.frame();
    expect([runs, a.value]).toEqual([3, 2]);

    const other = uiRuntime();
    const b = other.value(0);
    let tries = 0;
    other.mapper(() => {
      tries++;
      if (tries === 1) throw new Error('first run');
      return b.value;
    }, [b]);
    expect(() => other.frame()).toThrow('first run');
    b.value = 1;
    // A throw ends the frame loop: the next event's run (EventHandlerRegistry calls __mapperRun) finds the style awake.
    other.run();
    expect(tries).toBe(2);
  });

  it('a stopped style never wakes', () => {
    const ui = uiRuntime();
    const a = ui.value(0);
    let runs = 0;
    const mapper = ui.mapper(() => void (a.value, runs++), [a]);
    ui.frame();
    ui.stop(mapper);
    a.value = 1;
    ui.frame();
    expect(runs).toBe(1);
  });
});

describe('Reanimated sends a style only when what is in it changed', () => {
  const { shallowEqual } = load('hook/utils.ts', ['shallowEqual'], {});

  it('treats a new but equal origin or shadow as unchanged', () => {
    const style = () => ({ opacity: 1, transformOrigin: ['50%', '50%', 30], shadowOffset: { width: 1, height: 2 } });
    expect(shallowEqual(style(), style())).toBe(true);
  });

  // packages/ui useRedrawOnScreen and swipe-lane's redrawSlot tick a value two frames after a layout, so a view that
  // missed its last frame is sent the same transform again (HOUP-726, HOUP-774: a drum on its first row, a row stuck open).
  it('sends an unchanged transform again each time the style runs', () => {
    const style = () => ({ opacity: 1, transform: [{ translateX: 4 }], transformOrigin: ['50%', '50%', 30] });
    expect(shallowEqual(style(), style())).toBe(false);
    const kept = style();
    expect(shallowEqual(kept, { ...style(), transform: kept.transform })).toBe(true);
  });

  it('still sees every real change', () => {
    const base = { filter: [{ blur: 4 }, { opacity: 1 }] };
    expect(shallowEqual(base, { filter: [{ blur: 5 }, { opacity: 1 }] })).toBe(false);
    expect(shallowEqual(base, { filter: [{ blur: 4 }] })).toBe(false);
    expect(shallowEqual(base, { filter: [{ contrast: 4 }, { opacity: 1 }] })).toBe(false);
    expect(shallowEqual({ a: null }, { a: {} })).toBe(false);
    expect(shallowEqual({ a: [] }, { a: {} })).toBe(false);
  });

  it('the style updater uses that comparison', () => {
    const style = readFileSync(join(src, 'hook/useAnimatedStyle.ts'), 'utf8');
    expect(style).toContain('if (!shallowEqual(oldValues, newValues) || forceUpdate) {');
  });
});
