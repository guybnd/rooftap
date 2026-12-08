// Pop: a row leaves the list the moment its item is finished on screen (the
// Done stamp's hit), before the store has caught up (core pending-done.ts).
// Its place closes and it fades, by core POP_ROW_LEAVE, the picked mock's
// numbers. `usePendingDone` gives the ids; `PopRowLeave` wraps one row.
import * as React from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { POP_ROW_LEAVE, popSpring, springPhysics, pendingAddIds, pendingDoneIds, subscribePendingDone } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';
import { ArriveView } from './arrive';
import { usePopRowGone, usePopSlapRoom } from './pop-lift';

const EASE_IO = Easing.bezier(0.45, 0, 0.55, 1);
const CARRIED = springPhysics(popSpring(0.8, 1));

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
  const leaving = (useIsPendingDone(id) && open) || moved;
  const height = React.useRef(0);
  // A row on its way from the Add sheet: its place opens under it, and so does the room to the next row.
  const room = usePopSlapRoom(id);
  if (room) {
    return (
      <Arriving key="room" room={room} gap={gap}>
        {children}
      </Arriving>
    );
  }
  // At rest the row is a plain view: only a row that leaves is animated.
  if (!leaving) {
    return (
      // Each row is one of its page's stickers when the page is swept (arrive.tsx).
      <ArriveView key="in" onLayout={(e) => (height.current = e.nativeEvent.layout.height)}>
        {children}
      </ArriveView>
    );
  }
  return (
    <Leaving key="out" height={height.current} gap={gap} carried={moved}>
      {children}
    </Leaving>
  );
}

function Leaving({ height, gap, carried, children }: { height: number; gap: number; carried?: boolean; children: React.ReactNode }) {
  const still = useStillMotion();
  const t = useSharedValue(0);
  React.useEffect(() => {
    // A row carried to another day: its place closes on the mock's spring (rs 0.8, z 1), not the leave's tween.
    t.value = still ? 1 : carried ? withSpring(1, CARRIED) : withTiming(1, { duration: POP_ROW_LEAVE.ms, easing: EASE_IO });
  }, [carried, still, t]);
  const style = useAnimatedStyle(() => ({
    height: height > 0 ? height * Math.max(0, 1 - t.value) : undefined,
    marginBottom: -gap * Math.min(1, t.value),
    opacity: 1 - Math.min(1, t.value * POP_ROW_LEAVE.fadeBy),
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ overflow: 'hidden' }, style]}>
      {children}
    </Animated.View>
  );
}

function Arriving({ room, gap, children }: { room: SharedValue<number>; gap: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ marginBottom: -gap * (1 - Math.max(0, Math.min(1, room.value))) }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
