// Pop's page sweep (Guy's pick "tabs" A, Dec 7 2026), as the picked mock runs
// it (goTab): the page you leave has its stickers swept off one after
// another to the side away from the finger, then the page you land on has
// its stickers land one after another from the side the finger went to,
// each on its spring. Only the stickers on screen take part. The stickers
// are the page's blocks (ui ArriveView: cards, list groups, Hero ledes and
// anything a screen wraps in one). Guy's note was "Just allow to c cancel it
// with the animation settings", so Settings > Appearance > Animation speed
// has a Plain choice that leaves the page to shift the way it always has.
// The bar's own marker move is not part of this (pop-tab-sweep.tsx).
//
// Graphite (theme kit page 'rise', round 3 pick "page B", core
// GRAPHITE_PAGE) runs the same clock another way: the page you leave fades
// out whole over 120 ms, then the page you land on builds itself up, each
// block on screen rising into place 55 ms after the one above it (ui
// ArriveView, clock mode 3), and its edge lights go dark and ignite again
// (ui PageLightContext). The Plain animation choice turns it off the same way.
import * as React from 'react';
import { Dimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { GRAPHITE_GLOW, GRAPHITE_PAGE, POP_CLEAR_HIT, POP_TABS, springPhysics, useNavSpeed } from '@homeup/core';
import { addCoverPage } from './cover-pages';
import { POP_SWEEP_SETTLE_MS, PageLightContext, PopSweepContext, useStillMotion, useThemeMaterial, type PopSweep, type SweepBlock } from '@homeup/ui';

/**
 * Which way the last page change went: 1 for a tab to the right of the one
 * you were on, -1 for one to the left. Setting it starts the sweep's clock:
 * the page that leaves says how long its stickers take, and the page that
 * lands waits for that. The bar sets it as it switches (from the two tabs'
 * places); any other way to a page (More, a Home tile, search, Back) starts
 * one as the old page leaves, from the two pages' places in the tab order
 * (HOUP-783: those pages used to snap in).
 */
let went: 1 | -1 = 1;
// `outAt`: the moment the old page's stickers have left, as that page says it (a clock time, so a late start on a slow phone moves the landing with it).
// `left`: a page has left on this clock already, so the next page change needs a clock of its own.
// `goneAt`: the same moment, once it is known.
let sweep: { at: number; outAt: Promise<number>; say: (at: number) => void; left: boolean; goneAt: number | null } | null = null;
export function setSweepDirection(dir: 1 | -1): void {
  went = dir;
  let resolve: (at: number) => void = () => {};
  const outAt = new Promise<number>((r) => {
    resolve = r;
  });
  const now = { at: Date.now(), outAt, say: (() => {}) as (at: number) => void, left: false, goneAt: null as number | null };
  now.say = (at: number) => {
    if (now.goneAt === null) now.goneAt = at;
    resolve(at);
  };
  sweep = now;
}
/** How long after a move should have ended the net checks that the page on screen is shown. */
const NET_MS = 600;
/** A clock the bar started this long ago and no page left on is not this page change's. */
const STALE_SWEEP_MS = 1000;

/**
 * The page change under way, if any: it resolves once the page you left has
 * set its stickers moving off (they run on the UI thread from there), with
 * the time they are gone. A first visit mounts its page then (DeferredScene),
 * not at the end of the navigator's slide, which Pop and Graphite never show.
 */
export function pageLeaving(): Promise<number> | null {
  if (!sweep || Date.now() - sweep.at > STALE_SWEEP_MS) return null;
  return sweep.outAt;
}

// The app's opening draws at once (Guy, Dec 20 2026, HOUP-956: "Skip it on a cold start"): after a
// fresh start Home shows whole, with no stickers landing from above. Tab changes keep their moves.

/**
 * Every mounted page: its stickers, its jolt, and whether it is the one on screen. Asked at the
 * hit, not kept as "the page on screen": such a note can be left empty when a page is
 * mounted twice at start-up, until the next tab change, and then All clear hits nothing.
 */
const pages = new Set<{ blocks: Set<SweepBlock>; jolt: (inMs: number) => void; focused: () => boolean }>();
/**
 * Something big has hit the page at (`cx`, `cy`) in the window (the All clear
 * stamp): the page jolts and every sticker on screen hops once, the near
 * ones first.
 */
export function hitPopPage(cx: number, cy: number, inMs: number | (() => number) = 0): void {
  const left = typeof inMs === 'function' ? inMs : () => inMs;
  const page = [...pages].reverse().find((p) => p.focused());
  if (!page) return;
  // Told ahead of the hit (`inMs`), so every move is set on the UI clock now and none waits for a busy JS thread at the hit.
  page.jolt(left());
  const tall = Dimensions.get('window').height;
  page.blocks.forEach((block) =>
    block.measure((box) => {
      if (!box || box.y > tall || box.y + box.height < 0) return;
      block.hop(left() + Math.hypot(box.x + box.width / 2 - cx, box.y + box.height / 2 - cy) * POP_CLEAR_HIT.hopPerPx);
    })
  );
}

/** What the navigator tells a scene: it is coming on screen, or leaving it. */
export type SceneFocus = {
  /** `state`: the tab navigator's state changed (a tab switch heard by every page, focused or not). */
  addListener: (type: 'focus' | 'blur' | 'transitionEnd' | 'state', listener: () => void) => () => void;
  isFocused?: () => boolean;
  /** The tab navigator's state: which tab is on screen, and every tab's key in the bar's order. */
  getState?: () => { index: number; routes: readonly { key: string; name?: string }[] };
};

/** How long after its page landed a block that mounts still lands from the tap's side. */
const LATE_LANDING_MS = 1500;

/** The blocks on screen, top to bottom. A block whose box never comes back (its view has gone) is left out after a short wait, so the page is never held for it. */
function onScreen(blocks: Set<SweepBlock>, then: (shown: SweepBlock[]) => void) {
  const found: { block: SweepBlock; y: number }[] = [];
  let left = blocks.size;
  if (!left) return then([]);
  const tall = Dimensions.get('window').height;
  let told = false;
  const tell = () => {
    if (told) return;
    told = true;
    clearTimeout(late);
    then(found.sort((a, b) => a.y - b.y).map((f) => f.block));
  };
  const late = setTimeout(tell, 150);
  blocks.forEach((block) =>
    block.measure((box) => {
      if (told) return;
      if (box && box.y < tall && box.y + box.height > 0) found.push({ block, y: box.y });
      if (--left === 0) tell();
    })
  );
}

const PAGE_OUT = Easing.bezier(...GRAPHITE_PAGE.outEase);
const LIGHT_IN = Easing.bezier(...GRAPHITE_GLOW.fadeEase);

export function PopPageSweep({ navigation, routeKey, children }: { navigation: SceneFocus; routeKey?: string; children: React.ReactNode }) {
  const material = useThemeMaterial();
  const still = useStillMotion();
  const speed = useNavSpeed();
  const kind = material.kit.page;
  const rise = kind === 'rise';
  const sweeps = kind !== 'shift' && !still && speed !== 'plain';
  // Under a rise: the page's edge lights, dark while it lands, then ignited again.
  const lit = useSharedValue(1);
  // The page as a whole only steps: there while its stickers leave, gone after, back when the new ones land.
  const shown = useSharedValue(1);
  const blocks = React.useRef(new Set<SweepBlock>()).current;
  // A page that is drawn for the first time after a tab tap missed the tap: it lands from the tap's side all the same.
  // Not before the old page's stickers are gone: a first visit can mount while they are still leaving (DeferredScene).
  const landing = React.useRef<{ dir: 1 | -1; at: number } | null>(
    sweep && Date.now() - sweep.at < 1500 ? { dir: went, at: Math.max(Date.now(), sweep.goneAt ?? 0) } : null
  );
  const jolt = useSharedValue(0);
  // Left because a screen came over the tabs, and when (see `leave` below).
  const coverRef = React.useRef({ on: false, at: 0 });
  // The page's sweep clock: every sticker reads its own move from these four values.
  const mode = useSharedValue(0);
  const dirNow = useSharedValue(1);
  const t = useSharedValue(0);
  const orders = useSharedValue<Record<number, number>>({});
  const page = React.useMemo<PopSweep>(
    () => ({
      kind: rise ? 'rise' : 'sweep',
      add: (block) => {
        blocks.add(block);
        return () => {
          blocks.delete(block);
        };
      },
      landing: () => {
        const now = landing.current;
        if (!now) return null;
        const waitMs = now.at - Date.now();
        // A page whose content is drawn late (a slow first visit) still lands; a block that mounts long after that just appears.
        return waitMs > -LATE_LANDING_MS ? { dir: now.dir, waitMs: Math.max(0, waitMs) } : null;
      },
      shownAt: { at: 0 },
      clock: { mode, dir: dirNow, t, orders },
    }),
    [blocks, mode, dirNow, t, orders, rise]
  );

  React.useEffect(() => {
    if (!sweeps) {
      shown.value = 1;
      mode.value = 0;
      lit.value = 1;
      blocks.forEach((b) => b.rest());
      return;
    }
    // Each block's turn, top to bottom. Blocks of one group (a group card's slices) share the first one's turn.
    const turns = (list: SweepBlock[]) => {
      const turn: Record<number, number> = {};
      const groups = new Map<string, number>();
      let n = 0;
      list.forEach((block) => {
        if (block.group == null) {
          turn[block.id] = n++;
          return;
        }
        let at = groups.get(block.group);
        if (at == null) groups.set(block.group, (at = n++));
        turn[block.id] = at;
      });
      return turn;
    };
    // Each leave and each land is a turn: an answer that comes back after a later turn began is dropped,
    // or a slow leave could hide a page that has since come back.
    let turn = 0;
    // When the page is (or will be) on screen again after a landing: before that it has nothing to sweep off.
    let showsAt = 0;
    // Left because a screen came over the tabs (Settings, a sheet route), not for another page: it comes back as it was.
    // When it was covered: a page change started after that (a bar tap while a screen covered the tabs, which
    // sends this page no blur of its own) still brings it in with a move.
    // Kept on the component, not in this effect: a theme change made on that screen (Settings > Appearance) runs
    // this effect again, and a fresh `covered` brought the page back hidden, waiting on a landing that never came.
    const cover = coverRef.current;
    // The net under every move: a page that is the tab on screen is never left hidden. A hide or a landing
    // that loses its way (a leave heard while the page is still the focused tab, a landing whose clock never
    // comes back) left the whole page blank under the bar on the emulator, once in a dozen opens.
    const nets = new Set<ReturnType<typeof setTimeout>>();
    const net = (ms: number, evenWhileLanding = false) => {
      const id = setTimeout(() => {
        nets.delete(id);
        if (navigation.isFocused?.() !== true) return;
        // A landing under way has its own net at its end; the early one is only for a landing that never started.
        if (evenWhileLanding ? showsAt !== Infinity : Date.now() < showsAt) return;
        showsAt = Math.min(showsAt, Date.now());
        if (shown.value !== 1 || mode.value === 1) {
          mode.value = 0;
          shown.value = 1;
          blocks.forEach((b) => b.rest());
        }
      }, ms);
      nets.add(id);
    };
    const leave = () => {
      const tabs = navigation.getState?.();
      const me = tabs && routeKey ? tabs.routes.findIndex((r) => r.key === routeKey) : -1;
      if (tabs && me >= 0) {
        if (tabs.index === me) {
          cover.on = true;
          cover.at = Date.now();
          return;
        }
        // Not from a tap on the bar: this page change starts its own clock, the way the tab order goes.
        if (!sweep || sweep.left || Date.now() - sweep.at > STALE_SWEEP_MS) setSweepDirection(tabs.index > me ? 1 : -1);
      }
      cover.on = false;
      const now = sweep;
      if (!now) return;
      now.left = true;
      const dir = went;
      const mine = ++turn;
      if (Date.now() < showsAt) {
        // Left again before it had landed (quick taps): it stays off screen, and must not flash up whole to be swept off.
        shown.value = 0;
        mode.value = 0;
        now.say(Date.now());
        net(NET_MS);
        return;
      }
      if (rise) {
        // The page fades out whole; its blocks stay where they are.
        mode.value = 0;
        shown.value = withTiming(0, { duration: GRAPHITE_PAGE.outMs, easing: PAGE_OUT });
        now.say(Date.now() + GRAPHITE_PAGE.outMs);
        net(GRAPHITE_PAGE.outMs + NET_MS);
        return;
      }
      onScreen(blocks, (out) => {
        if (mine !== turn) {
          now.say(Date.now());
          return;
        }
        // Counted in turns, not blocks: the rows of one card leave on one turn.
        const order = turns(out);
        const count = new Set(Object.values(order)).size;
        const ms = count ? POP_TABS.outWaitMs + Math.min(count - 1, POP_TABS.outCap) * POP_TABS.outStepMs : 0;
        const whole = POP_TABS.outCap * POP_TABS.outStepMs + POP_TABS.outMs;
        orders.value = order;
        dirNow.value = dir;
        t.value = 0;
        mode.value = 1;
        t.value = withTiming(whole, { duration: whole, easing: Easing.linear });
        now.say(Date.now() + ms);
        // Off screen from here; its stickers are at rest again when the page has gone.
        shown.value = withDelay(ms, withTiming(0, { duration: 0 }));
        mode.value = withDelay(Math.max(ms, whole) + 80, withTiming(0, { duration: 0 }));
        net(Math.max(ms, whole) + NET_MS);
      });
    };
    const land = () => {
      const now = sweep;
      const mine = ++turn;
      const stillCovered = cover.on && !(now && now.at > cover.at);
      cover.on = false;
      if (!now || stillCovered) {
        // In focus with no page change behind it (the app opening, or back from under a screen over the tabs): just there.
        mode.value = 0;
        shown.value = 1;
        showsAt = 0;
        return;
      }
      const dir = went;
      // This page change has used the clock: the next one, from any page, starts its own.
      now.left = true;
      shown.value = 0;
      showsAt = Infinity;
      // A page with nothing to sweep (or that never hears it left) does not hold this one up.
      setTimeout(() => now.say(Date.now()), 120);
      // If this landing never gets as far as showing the page, the net shows it.
      net(NET_MS + 1500, true);
      now.outAt.then((outAt) => {
        landing.current = { dir, at: Math.max(Date.now(), outAt) };
        // The clock is set while the page is still off screen, so its first frame back already has every sticker off its place.
        if (mine !== turn) return;
        onScreen(blocks, (inn) => {
          if (mine !== turn) return;
          const left = Math.max(0, outAt - Date.now());
          showsAt = Date.now() + left;
          const whole = rise
            ? Math.max(0, inn.length - 1) * GRAPHITE_PAGE.arrive.staggerMs + GRAPHITE_PAGE.settleMs
            : Math.max(0, inn.length - 1) * POP_TABS.inStepMs + POP_SWEEP_SETTLE_MS;
          orders.value = turns(inn);
          dirNow.value = dir;
          t.value = -left;
          mode.value = rise ? 3 : 2;
          if (rise) {
            // The mock's light(to): dark as the page lands, lit `igniteMs` later.
            lit.value = 0;
            lit.value = withDelay(left + GRAPHITE_GLOW.igniteMs, withTiming(1, { duration: GRAPHITE_GLOW.fadeMs, easing: LIGHT_IN }));
          }
          t.value = withTiming(whole, { duration: whole + left, easing: Easing.linear });
          shown.value = withDelay(left, withTiming(1, { duration: 0 }));
          net(left + whole + NET_MS);
        });
      });
    };
    const mine = {
      blocks,
      focused: () => navigation.isFocused?.() ?? true,
      jolt: (inMs: number) => {
        jolt.value = withDelay(
          inMs,
          withSequence(
            withTiming(POP_CLEAR_HIT.joltPx, { duration: POP_CLEAR_HIT.joltMs, easing: Easing.bezier(0.16, 1, 0.3, 1) }),
            withSpring(0, springPhysics(POP_CLEAR_HIT.back))
          )
        );
      },
    };
    // A bar tap while a screen covers the tabs (Settings, a detail page) switches the tab under the cover.
    // This page heard its blur when the screen came over it, so it hears none now: it stayed shown through
    // the switch and was drawn together with the page that lands as the cover went (HOUP-1011, Settings to
    // Groceries on a Pixel). It was not on screen, so it has nothing to sweep off: it goes at once.
    /** Off screen at once, nothing swept: it was under a cover. When it is the tab again, it lands like any page change. */
    const goneUnder = () => {
      cover.on = false;
      ++turn;
      showsAt = 0;
      mode.value = 0;
      shown.value = 0;
      blocks.forEach((b) => b.rest());
    };
    const switchedUnder = () => {
      if (!cover.on) return;
      const tabs = navigation.getState?.();
      const me = tabs && routeKey ? tabs.routes.findIndex((r) => r.key === routeKey) : -1;
      if (!tabs || me < 0 || tabs.index === me) return;
      goneUnder();
    };
    // Told ahead by the route that takes the cover away (cover-pages.ts leaveCover): this page goes while the cover still hides it.
    // When it is the page the route goes to, it goes too, and lands on the page change's clock.
    const uncover = (isTo: (routeName: string) => boolean) => {
      if (!cover.on) return;
      const tabs = navigation.getState?.();
      const me = tabs && routeKey ? tabs.routes.findIndex((r) => r.key === routeKey) : -1;
      const to = tabs ? tabs.routes.findIndex((r) => r.name != null && isTo(r.name)) : -1;
      if (!sweep || sweep.left || Date.now() - sweep.at > STALE_SWEEP_MS) setSweepDirection(to >= 0 && me >= 0 && to < me ? -1 : 1);
      goneUnder();
    };
    pages.add(mine);
    const offFocus = navigation.addListener('focus', land);
    const offBlur = navigation.addListener('blur', leave);
    const offState = navigation.addListener('state', switchedUnder);
    const offCover = addCoverPage(uncover);
    return () => {
      offFocus();
      offBlur();
      offState();
      offCover();
      pages.delete(mine);
      nets.forEach(clearTimeout);
    };
  }, [navigation, routeKey, sweeps, rise, shown, blocks, jolt, mode, dirNow, t, orders, lit]);

  const style = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: jolt.value }] }));

  // One tree under every theme, so a live theme change never remounts the page: a page remounted from
  // under a plain shift (Marker sketch) into Graphite or Pop stayed blank until the app restarted.
  // Under a shift the wrapper only ever shows the page (`shown` 1, no jolt).
  return (
    <PageLightContext.Provider value={rise ? lit : null}>
      <PopSweepContext.Provider value={sweeps ? page : null}>
        <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>
      </PopSweepContext.Provider>
    </PageLightContext.Provider>
  );
}
