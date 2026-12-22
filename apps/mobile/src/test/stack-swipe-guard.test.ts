// Guard (stack swipe, Guy Dec 21 2026: "my next swipe is blocked until it settles", "if i drag along
// the bar ... i expect the cards to fly through", "if i slide back into a smaller card ... its super
// janky until it settles to the right size").
//
// Home's Pop card stack moves on one UI-thread value (`pos`). These checks fail a change that brings
// back what caused all three: a React-state lock on the stack's own pan while a card is in flight, a
// JS timer that commits a flick before the next one is allowed, or the stack's height handed back to
// layout (`height: 'auto'`) at the end of a move.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const file = resolve(__dirname, '../../../../packages/ui/src/components/now-card-stack.tsx');
const src = readFileSync(file, 'utf8');

/** The argument of every `.enabled(...)` call in the stack. */
const enabledArgs = (): string[] => {
  const out: string[] = [];
  const re = /\.enabled\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (i < src.length && depth > 0) {
      if (src[i] === '(') depth++;
      if (src[i] === ')') depth--;
      i++;
    }
    out.push(src.slice(start, i - 1));
  }
  return out;
};

describe('Home card stack moves on the UI thread with no JS lock', () => {
  it('never gates its pan on React state of a move in flight', () => {
    const args = enabledArgs();
    expect(args.length).toBeGreaterThan(0);
    for (const arg of args) expect(arg).not.toMatch(/busy|settl|queued|copyOn|moving|inFlight/i);
  });

  it('keeps no "busy" state and no timer that commits a flick or a pull back', () => {
    expect(src).not.toMatch(/useState[^\n]*\/\/[^\n]*in flight|\[busy, setBusy\]/);
    expect(src).not.toMatch(/FLICK_COMMIT_MS|BACK_COMMIT_MS/);
  });

  it('sets the stack height on the UI thread once per card, never every frame or back to layout mid-life', () => {
    expect(src).toMatch(/nowStackHeight\(/);
    // Round 14: a height that followed `pos` every frame laid out the whole page every frame (35 ms frames).
    expect(src).not.toMatch(/nowStackHeight\(deck\.pos\.value/);
    expect(src.match(/nowStackHeight\(sizeRank\(deck\),/g)?.length).toBe(2);
    expect(src).toMatch(/return deck\.sizeAt\.value !== NO_RANK \? deck\.sizeAt\.value : Math\.round\(deck\.pos\.value\);/);
    // Round 15: the height holds while a finger drags along the bar, and is let go with the finger.
    expect(src).toMatch(/deck\.grab\.value = 0;\n\s*deck\.sizeAt\.value = NO_RANK;/);
    // Review: the finger-down state is a shared value, so a mapper rebuilt mid-drag still sees the lift.
    expect(src).toMatch(/if \(to < 0 && steerOn\.value\) \{\n\s*steerOn\.value = 0;/);
    expect(src).toMatch(/if \(deck\.grab\.value\) return false;/);
    expect(src).not.toMatch(/height:\s*'auto'/);
  });

  it('mounts a card per queue item keyed by the item, so no card changes what it shows as the stack moves', () => {
    expect(src).toMatch(/base\.map\(\(item, q\) =>/);
    expect(src).toMatch(/key=\{item\.id\}/);
    expect(src).not.toMatch(/ROLES\[/);
  });

  it('draws its moving views once (FrozenSlots), so a React redraw never puts a card back where it first stood', () => {
    // On Android, opacity, transform and zIndex set on the UI thread are lost when React draws the view
    // again (primitives/frozen-slots.tsx). The phone showed card 1 back on top after every flick.
    expect(src).toMatch(/<FrozenSlots value=\{slots\}>\{tree\}<\/FrozenSlots>/);
    expect(src).toMatch(/\{deckTree\}/);
  });

  it('builds every frozen view from styles with no React inputs, so nothing ever draws them again', () => {
    // Round-2 phone run: the deck's style took `measured` and `origin` as deps, so each landing rebuilt the
    // deck's view and put its height back to the first answer (before any card was measured): an 80 px stack.
    const code = src.replace(/\/\/[^\n]*/g, '');
    for (const name of ['deckStyle', 'layerStyle', 'cardStyle', 'boxStyle', 'dropStyle', 'liftStyle', 'veilStyle']) {
      const at = code.indexOf(`const ${name} = useAnimatedStyle(`);
      expect(at, name).toBeGreaterThan(-1);
      const rest = code.slice(at);
      const end = rest.search(/\n {2}\}(, \[[^\]]*\])?\);/);
      expect(rest.slice(end, end + 8), `${name} takes no deps`).toMatch(/^\n {2}\}\);/);
    }
    expect(code).not.toMatch(/\blaid\b/);
  });


  it('starts a finish from clean peel values, and always lets go of a bar drag', () => {
    // Review of round 2: a second finish read the last peel's end (the card vanished until the hit), and
    // a bar drag released while the queue shrank left `grab` at 1, so no landing reached React again.
    // Round 3: set in `celebrate`, `outRank` hid the finished card itself until React drew it as leaving
    // (the next card showed for 0.7 s). So it is set in the commit that draws the leaving card.
    const celebrate = src.slice(src.indexOf('const celebrate = '), src.indexOf('const hit = '));
    expect(celebrate).not.toMatch(/outRank/);
    const start = src.slice(src.indexOf('const leavingId = '), src.indexOf('}, [leavingId]);'));
    expect(start).toMatch(/useLayoutEffect/);
    expect(start).toMatch(/deck\.outRank\.value = rank/);
    expect(start).toMatch(/deck\.outX\.value = 0/);
    const steer = src.slice(src.indexOf('if (to < 0 && steerOn.value) {'));
    expect(steer.indexOf('deck.grab.value = 0')).toBeGreaterThan(-1);
    expect(steer.indexOf('deck.grab.value = 0')).toBeLessThan(steer.indexOf('if (n < 2 || isLeaving) return;'));
  });

  it('never gives the stack or a card box no height (Fabric culls it, and the cards in it are never drawn)', () => {
    // Round 3 on the phone: the deck answered height 0 until measured, was culled, and no card ever mounted.
    const code = src.replace(/\/\/[^\n]*/g, '');
    for (const name of ['deckStyle', 'boxStyle']) {
      const rest = code.slice(code.indexOf(`const ${name} = useAnimatedStyle(`));
      const body = rest.slice(0, rest.search(/\n {2}\}\);/));
      expect(body, name).not.toMatch(/height:\s*0\b/);
      expect(body, name).toMatch(/UNMEASURED_H/);
    }
  });

  it('orders the cards on the UI thread by zIndex on the outer view (React order only a fallback)', () => {
    // Round 16: React re-sorting the cards at each landing moved every card's views (300 to 400 per swipe).
    expect(src).toMatch(/const order = base\.map\(\(item, q\) => \(\{ item, q \}\)\)\.reverse\(\);/);
    expect(src).not.toMatch(/\.sort\(\(a, b\) => b\.d - a\.d\)/);
    // Round 3 on the phone: React re-sorted the cards after each landing, seconds late, so the last card
    // stayed drawn over the new top card (and its veil showed as a blank card) until React caught up.
    const code = src.replace(/\/\/[^\n]*/g, '');
    // Round 6: with the height on the same view, the first card kept coming back on top. The order sits
    // alone on the outermost view, which no layout prop ever touches.
    const layer = code.slice(code.indexOf('const layerStyle = useAnimatedStyle('));
    const layerBody = layer.slice(0, layer.search(/\n {2}\}\);/));
    // Round 10: a React commit brought back each card's first answer, so the card on top at mount came
    // back on top. The first answer (JS thread) is the same for every card; React's order decides then.
    expect(layerBody).toMatch(/const layer = onUiThread\(\) \? cardLayer\(deck, at, gone\) : REST_LAYER;/);
    expect(code).toMatch(/return \(globalThis as \{ __RUNTIME_KIND\?: number \}\)\.__RUNTIME_KIND === 2;/);
    // Rounds 6 to 8: on RN 0.86 Fabric a native zIndex never reorders (updateDrawingOrder is a no-op);
    // only a shadow-tree commit does. Reanimated sends a lone zIndex down its fast path, so on Android
    // every zIndex goes out with transformOrigin (not on the fast list), which forces the commit.
    // Round 9: shadowOpacity failed, because Reanimated drops it on Android (style config) before it leaves JS.
    expect(layerBody).toMatch(/\{ zIndex: layer, opacity: seen, transformOrigin: \['50%', '50%', layer\] \}/);
    expect(layerBody).not.toMatch(/shadow(Opacity|Radius|Offset)/);
    // The key must reach C++ on Android and stay off Reanimated's fast list (checked on each Reanimated upgrade).
    const rea = resolve(require.resolve('react-native-reanimated/package.json'), '..');
    const config = readFileSync(resolve(rea, 'src/common/style/config.ts'), 'utf8');
    expect(config).toMatch(/\btransformOrigin: \{ process: processTransformOrigin \}/);
    const proxy = readFileSync(resolve(rea, 'Common/cpp/reanimated/NativeModules/ReanimatedModuleProxy.cpp'), 'utf8');
    const fast = proxy.slice(proxy.indexOf('synchronousPropNames = {'), proxy.indexOf('};', proxy.indexOf('synchronousPropNames = {')));
    expect(fast).toMatch(/"zIndex"/);
    expect(fast).not.toMatch(/"transformOrigin"/);
    expect(code).toMatch(/const REORDER_VIA_COMMIT = Platform\.OS === 'android';/);
    expect(code).toMatch(/<Animated\.View style=\{\[FILL, layerStyle\]\} pointerEvents="box-none">\s*<Animated\.View style=\{\[BOX, boxStyle\]\}/);
    const box = code.slice(code.indexOf('const boxStyle = useAnimatedStyle('));
    expect(box.slice(0, box.search(/\n {2}\}\);/))).not.toMatch(/zIndex/);
    // Round 5 (Pixel 8): an elevation never reorders. Nothing in the stack sets an elevation.
    expect(code).not.toMatch(/elevation:/);
    const layers = code.slice(code.indexOf('function cardLayer('), code.indexOf('function useRankValue('));
    expect(layers).not.toMatch(/return 0;/);
    // Each zIndex change is a shadow-tree commit on Android: layers move in whole steps, never every frame.
    expect(layers).toMatch(/const raw = nowStackPlace\(at\.value, deck\.pos\.value, n\);/);
    expect(layers).toMatch(/const d = Math\.round\(raw\) % Math\.max\(1, n\);/);
    // Round 13: a spring's overshoot made the landing card flicker between "card before" and top.
    expect(layers).not.toMatch(/\bd > n - 1/);
    // Review: the card before, half way off the left and still over the stack, stays over it on a long move.
    expect(layers).toMatch(/if \(n >= 2 && raw > n - 1 && raw < n - 0\.5\) return 33;/);
    const kinds = readFileSync(resolve(require.resolve('react-native-worklets/package.json'), '..', 'src/runtimeKind.ts'), 'utf8');
    expect(kinds).toMatch(/UI = 2,/);
  });
});

