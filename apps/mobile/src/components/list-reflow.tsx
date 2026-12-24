// A long list that closes the gap a row leaves, and opens one for a row that
// comes back, instead of jumping (HOUP-1129). React Native's LayoutAnimation
// does nothing on Android in the new architecture, so the list does it itself:
//
// - `useListReflow` keeps a row that left in the list a moment longer, with no
//   height, so the rows under it close up over it (ClosingGap).
// - `ReflowCell` is the list's cell. While a change the page announced moves
//   the rows, Reanimated's layout transition carries each cell from its old
//   place to the new one.
//
// The transition lives where the views are mounted, so the new place and the
// start of the slide are one. A `transform` cannot do this: the native driver
// moves a view ahead of a commit that is still on its way (the rows jump down
// first), and Android then lays the last value it ran over every later commit
// (the second slide starts with a flash).
//
// A cell's `layout` prop counts from the NEXT commit: Android reads what a
// commit moves before React hands the prop over. FlashList also places its rows
// in two commits, the first by their old heights. So the slide goes on in a
// commit where nothing moves, the rows change, and it goes off in a commit
// where nothing moves before the leaving rows go. All in one frame.
//
// It goes off only once the screen says that every slide is over. The clock
// here runs on while a busy phone holds the screen up, and a slide that has
// not started when its cell loses the `layout` prop never starts: the row
// stays at its old place until its next move.
// PageList takes the hook's answer as `reflow`. At rest nothing here runs.
import * as React from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { Easing, runOnJS, runOnUI, useAnimatedStyle, useSharedValue, withTiming, type LayoutAnimationFunction, type SharedValue } from 'react-native-reanimated';
import type { FlashListRef } from '@shopify/flash-list';
import { LIST_REFLOW, isLeaving, rowsWithLeaving } from '@homeup/core';
import { layoutSlide, useStillMotion } from '@homeup/ui';

const EASE = Easing.bezier(...LIST_REFLOW.bezier);
/** An announced change that never comes is forgotten after this long. */
const WAIT_MS = 1000;
/** The screen can start a slide a few frames after the clock here. */
const LATE_MS = 60;
/** A slide that never says it is over is given up after this long. */
const GIVE_UP_MS = 3000;
/** How long a page takes to ease to a new end. */
const EASE_DOWN_MS = 400;

/** Runs `start` once what was just drawn is on the screen. Returns the way to call it off. */
function onScreen(start: () => void): () => void {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(start);
  });
  return () => cancelAnimationFrame(frame);
}

/** Calls `then` once nothing runs on the screen. */
function whenStill(running: SharedValue<number>, then: () => void): void {
  runOnUI(() => {
    'worklet';
    let from = 0;
    const look = (now: number) => {
      from ||= now;
      if (running.value > 0 && now - from < GIVE_UP_MS) {
        requestAnimationFrame(look);
        return;
      }
      running.value = 0;
      runOnJS(then)();
    };
    // What was mounted last starts its slides on the next frame.
    requestAnimationFrame(() => requestAnimationFrame(look));
  })();
}

/** What the page announced, and what the cells ask as they draw. */
interface Gate {
  /** A change is on its way until then. */
  until: number;
  /** How tall each row was before the change. */
  heights: Map<string, number>;
  /** The rows as drawn now, by their place in the list. */
  ids: string[];
}
const isOpen = (gate: Gate) => gate.until > Date.now();

interface Cells {
  /** How the rows go to any new place, while they slide. */
  slide: LayoutAnimationFunction | undefined;
  /** How many slides run on the screen now. */
  running: SharedValue<number>;
  /** Rows on their way out or just back: the others slide over them. */
  low: ReadonlySet<string>;
  gate: Pick<Gate, 'ids'>;
  /** Asks the list to leave the page where it is as its rows move. */
  hold: () => void;
}
const NONE: ReadonlySet<string> = new Set();

export interface ListReflow<T> {
  /** The rows to draw, with the ones on their way out (`isLeaving`). */
  rows: T[];
  /** Call right before the data changes. */
  before: () => void;
  cells: Cells;
  /** Room to keep under the last row while rows leave, or a page at its end would drop at once. */
  foot: number;
}

interface ReflowOptions<T> {
  /** Which rows close up; the others (a label) just go. */
  leaves: (row: T) => boolean;
  /** The page's own room under its last row. */
  under: number;
  /** Which page the list shows: rows of another one (a folder opened) do not stay on it. */
  page: string | null;
}

export function useListReflow<T extends { id: string }>(list: React.RefObject<FlashListRef<T> | null>, rows: T[], { leaves, under, page }: ReflowOptions<T>): ListReflow<T> {
  const still = useStillMotion();
  const running = useSharedValue(0);
  const slide = React.useMemo(() => layoutSlide(LIST_REFLOW.ms, EASE, running), [running]);
  const [gate] = React.useState<Gate>(() => ({ until: 0, heights: new Map(), ids: [] }));
  const [now, setNow] = React.useState({
    rows,
    shown: rows,
    /** The rows to show once the cells are ready to slide. */
    next: null as T[] | null,
    phase: 'rest' as 'rest' | 'slides' | 'ends',
    low: NONE,
    // Counts the changes that move rows, so an answer from the server in the middle of one does not start its time again.
    turn: 0,
    foot: 0,
    under,
    page,
  });
  let drawn = now;
  if (now.rows !== rows || now.page !== page) {
    const last = now.next ?? now.shown;
    const stayed = last.filter((row) => !isLeaving(row));
    const same = stayed.length === rows.length && stayed.every((row, i) => row.id === rows[i].id);
    drawn = { ...now, rows, under, page };
    if (now.page !== page) {
      gate.until = 0;
      Object.assign(drawn, { shown: rows, next: null, foot: 0, turn: now.phase === 'rest' ? now.turn : now.turn + 1 });
    } else if (same) {
      // The same files, read again: the ones on their way out go on.
      const read = rowsWithLeaving(last, rows, () => null);
      Object.assign(drawn, now.next ? { next: read } : { shown: read });
    } else if (isOpen(gate)) {
      const next = rowsWithLeaving(last, rows, (row) => (leaves(row) ? (gate.heights.get(row.id) ?? null) : null));
      const [before, after] = [new Set(stayed.map((row) => row.id)), new Set(rows.map((row) => row.id))];
      const gone = stayed.filter((row) => !after.has(row.id));
      Object.assign(drawn, {
        next,
        phase: 'slides',
        low: new Set(next.filter((row) => isLeaving(row) || !before.has(row.id)).map((row) => row.id)),
        turn: now.turn + 1,
        // All the page loses at its end at once: rows, a label that went with them, the room under a bar.
        foot: now.foot + (gone.length === 0 ? 0 : gone.reduce((sum, row) => sum + (gate.heights.get(row.id) ?? 0), Math.max(0, now.under - under))),
      });
    } else {
      // Other files: a search. In the middle of a slide the cells still slide, so they get its whole time.
      Object.assign(drawn, { shown: rows, next: null, turn: now.phase === 'rest' ? now.turn : now.turn + 1 });
    }
    setNow(drawn);
  } else if (now.under !== under) {
    setNow({ ...now, under });
  }
  const { shown, next, phase, low, turn, foot } = drawn;
  gate.ids = shown.map((row) => row.id);

  // Both before the screen draws again.
  React.useLayoutEffect(() => {
    if (!next) return;
    setNow((was) => (was.next ? { ...was, shown: was.next, next: null } : was));
  }, [next]);
  React.useLayoutEffect(() => {
    if (phase !== 'ends') return;
    setNow((was) => (was.phase === 'ends' ? { ...was, shown: was.rows, phase: 'rest', low: NONE } : was));
  }, [phase]);

  const latest = React.useRef({ shown, under });
  React.useEffect(() => {
    latest.current = { shown, under };
  });
  const before = React.useCallback(() => {
    if (still) return;
    gate.until = Date.now() + WAIT_MS;
    gate.heights.clear();
    latest.current.shown.forEach((row, index) => {
      const at = list.current?.getLayout(index);
      if (at) gate.heights.set(row.id, at.height);
    });
  }, [gate, list, still]);

  React.useEffect(() => {
    if (!isOpen(gate)) return;
    // The list lays the change out before the next frame.
    return onScreen(() => (gate.until = 0));
  }, [gate, rows]);
  React.useEffect(() => {
    if (turn === 0) return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    let on = true;
    const settle = () => {
      if (!on) return;
      const at = list.current;
      const end = at ? at.getFirstItemOffset() + at.getChildContainerDimensions().height + latest.current.under - at.getWindowSize().height : 0;
      setNow((was) => ({ ...was, phase: 'ends' }));
      // At the end of the page there is nothing to come up from below: the page eases down, then lets its extra room go.
      const past = !!at && at.getAbsoluteLastScrollOffset() > Math.max(0, end);
      if (past) at.scrollToOffset({ offset: Math.max(0, end), animated: true });
      wait = setTimeout(() => setNow((was) => ({ ...was, foot: 0 })), past ? EASE_DOWN_MS : 0);
    };
    const callOff = onScreen(() => (wait = setTimeout(() => whenStill(running, settle), LIST_REFLOW.ms + LATE_MS)));
    return () => {
      on = false;
      callOff();
      clearTimeout(wait);
    };
  }, [turn, list, running]);

  const slides = phase === 'slides' ? slide : undefined;
  const hold = React.useCallback(() => list.current?.prepareForLayoutAnimationRender(), [list]);
  const cells = React.useMemo(() => ({ slide: slides, running, low, gate, hold }), [slides, running, low, gate, hold]);
  return React.useMemo(() => ({ rows: shown, before, cells, foot }), [shown, before, cells, foot]);
}

const CellsContext = React.createContext<Cells | null>(null);
export const ReflowProvider = CellsContext.Provider;

/** FlashList's cell for a list with `reflow`. */
export const ReflowCell = React.forwardRef<View, ViewProps & { index: number }>(function ReflowCell({ style, index, ...rest }, ref) {
  const cells = React.useContext(CellsContext);
  const slide = cells?.slide;
  const slides = slide !== undefined;
  const id = cells?.gate.ids[index];
  const was = React.useRef<{ id?: string; view: number; fresh: boolean } | null>(null);
  const last = was.current;
  // A cell that takes a row in the middle of a slide stands where another row is, or is on its way to
  // that row's place: it takes a fresh view, which is put straight in its place.
  const took = slides && last?.id !== id;
  const view = (last?.view ?? 0) + (last && took ? 1 : 0);
  const fresh = slides && (took || !!last?.fresh);
  React.useLayoutEffect(() => {
    was.current = { id, view, fresh };
  }, [id, view, fresh]);
  // Or the list scrolls to keep its first row in view, and the rows jump before they slide. It forgets
  // this after each commit, and a cell is heard before the list places its rows.
  React.useLayoutEffect(() => {
    if (slides) cells?.hold();
  });
  return <Animated.View key={view} ref={ref} layout={fresh ? undefined : slide} style={id !== undefined && cells?.low.has(id) ? [style, LOW] : style} {...rest} />;
});
const LOW: ViewStyle = { zIndex: -1 };

/** Room for a card's shadow beside the box that cuts it. */
const SPILL = 8;
const CUT: ViewStyle = { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' };

interface ClosingGapProps {
  /** The row's own height. */
  height: number;
  /** How much of the row showed as it left. */
  opacity: number;
  /** The row was the last of its card: the shadow under the card rises with it. */
  foot: boolean;
  /** The corner of the row under it, when that row is the card's first now: the card shows behind the corner until it is at the top. */
  tuck: number;
  /** The row's slice of the card. */
  className?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/** Where a row was, for a row that `isLeaving`: it pales to nothing and its height closes, but it takes no room in the list from the start, and the rows under it come up as fast. Give it `key={item.id}`. */
export function ClosingGap({ height, opacity, foot, tuck, className, style, children }: ClosingGapProps) {
  const closed = useSharedValue(0);
  const running = React.useContext(CellsContext)?.running;
  // In step with the rows that slide up: they start as the change is mounted, on the next frame.
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      runOnUI(() => {
        'worklet';
        if (running) running.value += 1;
        closed.value = withTiming(1, { duration: LIST_REFLOW.ms, easing: EASE }, () => {
          if (running) running.value = Math.max(0, running.value - 1);
        });
      })();
    });
    return () => cancelAnimationFrame(frame);
  }, [closed, running]);
  // A box as tall as the row slides up in one that stands still, so what shows is the row from its head
  // down to the foot that rises. The row itself stays where it was.
  const way = height + tuck;
  const card = useAnimatedStyle(() => ({ transform: [{ translateY: -way * closed.value }] }), [way]);
  const row = useAnimatedStyle(() => ({ opacity: opacity * (1 - closed.value), transform: [{ translateY: way * closed.value }] }), [way, opacity]);
  const tall = way + (foot ? SPILL : 0);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[CUT, { left: -SPILL, right: -SPILL, height: tall }]}>
      <Animated.View style={[CUT, { height: tall }, card]}>
        <View className={className} style={[style, { height: way, marginHorizontal: SPILL, overflow: 'hidden' }]}>
          <Animated.View style={row}>{children}</Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}
