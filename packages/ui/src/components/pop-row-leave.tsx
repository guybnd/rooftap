// Pop: a row leaves the list the moment its item is finished on screen (the
// Done stamp's hit), before the store has caught up (core pending-done.ts).
// Its place closes and it fades, by core POP_ROW_LEAVE, the picked mock's
// numbers. `usePendingDone` gives the ids; `PopRowLeave` wraps one row.
import * as React from 'react';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { POP_ROW_BACK, POP_ROW_LEAVE, popSpring, springPhysics, pendingAddIds, pendingDoneIds, subscribePendingDone } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';
import { ArriveView } from './arrive';
import { registerPopRowCarry, usePopRowGone, usePopSlapRoom } from './pop-lift';
import { PopEnterView } from './pop-enter';

const EASE_IO = Easing.bezier(0.45, 0, 0.55, 1);
const CARRIED = springPhysics(popSpring(0.8, 1));

/** Rows whose place stays a while after the finish: the stamp shows on it first (the peel swipe's Done). */
const heldUntil = new Map<string, number>();
/** Keeps `id`'s place open for `ms` after it is finished on screen, then it closes as usual. */
export function holdPopRowLeave(id: string, ms: number): void {
  heldUntil.set(id, Date.now() + ms);
  setTimeout(() => {
    if ((heldUntil.get(id) ?? 0) <= Date.now()) heldUntil.delete(id);
  }, ms + 50);
}

/**
 * How long until row `id`'s leave has played out, when its place is held (a peeled row's stamp
 * shows on it first), or 0. A screen that writes the finish waits this long: the write re-sorts
 * the row, and a row moved mid-leave closes its old place in one frame.
 */
export function popRowLeaveWaitMs(id: string): number {
  const held = heldUntil.get(id);
  return held ? Math.max(0, held - Date.now()) + POP_ROW_LEAVE.ms : 0;
}

/** The ids finished on screen and not yet in the store. */
export function usePendingDone(): ReadonlySet<string> {
  return React.useSyncExternalStore(subscribePendingDone, pendingDoneIds, pendingDoneIds);
}

/** The ids added and still on their way to the list (a sticker flying out of the Add sheet). */
export function usePendingAdd(): ReadonlySet<string> {
  return React.useSyncExternalStore(subscribePendingDone, pendingAddIds, pendingAddIds);
}

/** Whether this one id is finished on screen: only a change to it draws the caller again. */
export function useIsPendingDone(id: string | null | undefined): boolean {
  const read = React.useCallback(() => !!id && pendingDoneIds().has(id), [id]);
  return React.useSyncExternalStore(subscribePendingDone, read, read);
}

/**
 * One row of a list. While `id` is finished on screen and `open` (the store
 * still has it as open), its place closes. `gap` is the room the list keeps
 * between two rows, which closes with it.
 */
export function PopRowLeave({ id, open, gap = 0, children }: { id: string; open: boolean; gap?: number; children: React.ReactNode }) {
  const owner = React.useRef({}).current;
  const moved = usePopRowGone(id, owner);
  const wants = (useIsPendingDone(id) && open) || moved;
  // Once a leave starts it plays out, even when the store catches up a frame later (the row is
  // done, so it is no longer open): only then does the row come back in its new place.
  const [playing, setPlaying] = React.useState(false);
  if (wants && !playing) setPlaying(true);
  const leaving = wants || playing;
  const played = React.useCallback(() => setPlaying(false), []);
  const height = React.useRef(0);
  // A row on its way from the Add sheet: its place opens under it, and so does the room to the next row.
  const room = usePopSlapRoom(id);
  const was = React.useRef({ leaving, turn: 0 });
  if (was.current.leaving && !leaving) was.current.turn++;
  was.current.leaving = leaving;
  if (room) {
    return (
      <Arriving key="room" room={room} gap={gap}>
        {children}
      </Arriving>
    );
  }
  // One tree whether it stays or leaves: a row that started to leave must not be drawn
  // again from scratch (a peeled-off row came back, whole, for most of a second). Only
  // once a leave is over and the row stays after all (the store has it as done, in its
  // new place) is its box new.
  return (
    // Each row is one of its page's stickers when the page is swept (arrive.tsx).
    <ArriveView key="in" onLayout={(e) => !leaving && (height.current = e.nativeEvent.layout.height)}>
      {/* Back after a leave (a finished row at the foot of its day): it rises in on a new box. */}
      <PopEnterView key={was.current.turn} enter={POP_ROW_BACK} play={was.current.turn > 0}>
        <Leaving id={id} leaving={leaving} height={height.current} gap={gap} carried={moved} onPlayed={played} waitMs={leaving ? Math.max(0, (heldUntil.get(id) ?? 0) - Date.now()) : 0}>
          {children}
        </Leaving>
      </PopEnterView>
    </ArriveView>
  );
}

function Leaving({
  id,
  leaving,
  height,
  gap,
  carried,
  waitMs = 0,
  onPlayed,
  children,
}: {
  id?: string;
  leaving: boolean;
  height: number;
  gap: number;
  carried?: boolean;
  waitMs?: number;
  /** The leave has played out. */
  onPlayed?: () => void;
  children: React.ReactNode;
}) {
  const still = useStillMotion();
  const t = useSharedValue(0);
  // Decided once, as it starts to leave.
  const [from, setFrom] = React.useState<{ height: number; wait: number } | null>(null);
  if (leaving && !from) setFrom({ height, wait: waitMs });
  // Carried off (the lift's carry): the close starts on the UI thread as the copy goes, before
  // the page is drawn again; the draw that follows only takes over (848t: 0.4 s late).
  const startH = useSharedValue(0);
  const startedRef = React.useRef(false);
  const heightRef = React.useRef(height);
  heightRef.current = height;
  const playedRef = React.useRef(onPlayed);
  playedRef.current = onPlayed;
  React.useEffect(() => {
    if (!id || still) return;
    const playedLate = () => playedRef.current?.();
    return registerPopRowCarry(id, () => {
      if (startedRef.current || heightRef.current <= 0) return;
      startedRef.current = true;
      startH.value = heightRef.current;
      t.value = withSpring(1, CARRIED, (finished) => {
        'worklet';
        if (finished !== undefined) runOnJS(playedLate)();
      });
    });
  }, [id, still, startH, t]);
  React.useEffect(() => {
    if (!from) return;
    if (startedRef.current) {
      // Already closing on the UI thread: it plays out there.
      startedRef.current = false;
      return;
    }
    // A row carried to another day: its place closes on the mock's spring (rs 0.8, z 1), not the leave's tween.
    // Over or cut short, it is played: a row is never left waiting on a leave that stopped.
    const end = () => {
      'worklet';
      if (onPlayed) runOnJS(onPlayed)();
    };
    if (still) {
      t.value = 1;
      onPlayed?.();
      return;
    }
    const go = carried ? withSpring(1, CARRIED, end) : withTiming(1, { duration: POP_ROW_LEAVE.ms, easing: EASE_IO }, end);
    t.value = from.wait > 0 ? withDelay(from.wait, go) : go;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carried, from, still, t]);
  const h = from?.height ?? 0;
  const style = useAnimatedStyle(() => {
    // At rest it says nothing, so the row lays itself out as usual.
    if (t.value <= 0) return {};
    const fromH = h > 0 ? h : startH.value;
    return {
      height: fromH > 0 ? fromH * Math.max(0, 1 - t.value) : undefined,
      marginBottom: -gap * Math.min(1, t.value),
      opacity: 1 - Math.min(1, t.value * POP_ROW_LEAVE.fadeBy),
    };
  }, [h, gap, startH]);
  return (
    <Animated.View pointerEvents={from ? 'none' : 'auto'} style={[from ? { overflow: 'hidden' } : null, style]}>
      {children}
    </Animated.View>
  );
}

function Arriving({ room, gap, children }: { room: SharedValue<number>; gap: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ marginBottom: -gap * (1 - Math.max(0, Math.min(1, room.value))) }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
