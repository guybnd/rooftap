// HOUP-68: native port of apps/web/src/components/ui/swipe-actions.tsx
// (Hearth M3: right=complete/left=snooze). The web version hand-rolls pointer
// tracking because the browser gives no gesture primitive; on native,
// react-native-gesture-handler's `Gesture.Pan` + Reanimated own the tracking,
// threshold-crossing tick() haptic, and the clamp/spring-back.
import * as React from 'react';
import { Pressable, Text, View, type ViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { POP_HOLD, POP_PEEL, springPhysics } from '@homeup/core';
import { cn } from '../lib/cn';
import { select, tick } from '../lib/haptics';
import { popPressLetGo, usePopPress } from '../primitives/pop-press';
import { usePopHold } from '../primitives/pop-hold';
import { usePopBoxFill, usePopInk, usePopPage, usePopRowFrame } from '../theme/sketch';
import { PopRowFace } from './pop-row-face';
import { PeelLine, type PeelCommand } from './peel-line';

const POP_SWIPE_GO = '#8EF0B4';
const POP_SWIPE_STOP = '#FF7FC0';

export interface SwipeConfig {
  /** Background tint class shown while dragging below the trigger threshold. */
  bg: string;
  /** Stronger background class once past the trigger threshold (action will fire). */
  activeBg: string;
  /** Icon revealed behind the row. */
  icon: React.ReactNode;
  /** Short action label shown beside the icon (e.g. "Got it", "Uncheck"). */
  label?: string;
}

export interface SwipeActionsProps extends ViewProps {
  children: React.ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  right?: SwipeConfig;
  left?: SwipeConfig;
  disabled?: boolean;
  /**
   * Fires after a sustained press-and-hold. Composed with the swipe `Pan` via
   * `Gesture.Race` so RNGH's own arbitration picks a winner — nesting a plain
   * RN `Pressable.onLongPress` inside this component's `GestureDetector`
   * (the pre-HOUP-198 approach on task/setup/grocery rows) doesn't reliably
   * fire: the Pan recognizer claims the native touch responder before the
   * Pressable's JS-timer-based long-press can complete, most visible on
   * release builds. Omit to disable long-press entirely.
   */
  onLongPress?: () => void;
  /** Hold duration before `onLongPress` fires (ms). Default 500. */
  longPressMs?: number;
  /** Fires when a hold begins (press-down, before pan-vs-hold is resolved) — drive a `holdProgress` fill from here. */
  onHoldStart?: () => void;
  /** Fires when the hold ends (release, cancel, or a resolved long-press). */
  onHoldEnd?: () => void;
  /**
   * Pop only: the commands the peel line shows for each side, in the order
   * they land. The first one is what `onSwipeRight`/`onSwipeLeft` already
   * does, so give it only to add a second: one sticker showing still means
   * armed, and the line stays open once the second lands. Left out, the row
   * peels and behaves exactly as it does now, in one move.
   */
  rightLine?: PeelCommand[];
  leftLine?: PeelCommand[];
}

/**
 * The one peel line that is open, anywhere. A line closes when another opens,
 * and a screen closes it with `closeOpenPeelLine` when its list is scrolled or
 * a tap lands somewhere else.
 */
let openLineNow: (() => void) | null = null;
export function closeOpenPeelLine(): void {
  const close = openLineNow;
  openLineNow = null;
  close?.();
}

const TRIGGER = 72; // px past which the action fires on release
const FOLD = springPhysics(POP_PEEL.fold);
const BACK = springPhysics(POP_PEEL.back);
const MAX = 200; // px clamp
const LONG_PRESS_SLOP_PX = 10; // matches Gesture.LongPress's own default maxDistance

// A Home row sticker's drop (3x4) needs room inside the clipping root, and
// so does the pixel the sticker springs back past its place by (Hearth 8.2).
const FRAME_ROOM = {
  paddingLeft: 1,
  paddingTop: 1,
  paddingRight: 3,
  paddingBottom: 4,
  marginLeft: -1,
  marginTop: -1,
  marginRight: -3,
  marginBottom: -4,
  borderRadius: 0,
} as const;
const FRAME_UNDERLAY = { left: 1, top: 1, right: 3, bottom: 4 } as const;

export function SwipeActions({
  children,
  onSwipeRight,
  onSwipeLeft,
  right,
  left,
  disabled,
  onLongPress,
  longPressMs = 500,
  onHoldStart,
  onHoldEnd,
  rightLine,
  leftLine,
  className,
  ...props
}: SwipeActionsProps) {
  const offset = useSharedValue(0);
  const [displayOffset, setDisplayOffset] = React.useState(0);
  const crossedTrigger = React.useRef(false);

  const syncDisplayOffset = React.useCallback((value: number) => setDisplayOffset(value), []);
  const fireTick = React.useCallback(() => tick(), []);
  const fireRight = React.useCallback(() => (rightLine?.[0] ? rightLine[0].onPress() : onSwipeRight?.()), [onSwipeRight, rightLine]);
  const fireLeft = React.useCallback(() => (leftLine?.[0] ? leftLine[0].onPress() : onSwipeLeft?.()), [onSwipeLeft, leftLine]);
  const fireLongPress = React.useCallback(() => onLongPress?.(), [onLongPress]);
  const fireHoldStart = React.useCallback(() => onHoldStart?.(), [onHoldStart]);
  const fireHoldEnd = React.useCallback(() => onHoldEnd?.(), [onHoldEnd]);

  // In a Home row sticker the row spans the whole sticker and carries its pill.
  const frame = usePopRowFrame();
  // The sticker's press (Hearth 8.2): the row inside sinks it once the finger
  // rests. A pull takes it back up at once, with no bounce (Guy's rule: a
  // swipe never presses the sticker, it just comes away).
  const press = usePopPress();
  const { sink, pulled } = press;
  // Pop: holding a sticker shakes it, buzzes up and pops it free, in place
  // of the fill the other themes draw (Guy's pick "hold" A).
  const popRow = !!frame;
  // The commands each side shows under the peel. The first is what the row
  // already does on a swipe; a second one keeps the line open for a tap.
  const lineRight = React.useMemo<PeelCommand[]>(
    () => rightLine ?? (right && onSwipeRight ? [{ label: right.label ?? 'Done', onPress: onSwipeRight, tone: 'go' }] : []),
    [rightLine, right, onSwipeRight]
  );
  const lineLeft = React.useMemo<PeelCommand[]>(
    () => leftLine ?? (left && onSwipeLeft ? [{ label: left.label ?? 'Later', onPress: onSwipeLeft, tone: 'stop' }] : []),
    [leftLine, left, onSwipeLeft]
  );
  const peels = popRow && (lineRight.length > 0 || lineLeft.length > 0);
  /** Every command closes the line behind it, whether tapped or armed. */
  const withClose = React.useCallback(
    (commands: PeelCommand[]) => commands.map((command) => ({ ...command, onPress: () => { closeLineRef.current(); command.onPress(); } })),
    []
  );
  /** Which side's line is open for a tap, if any. */
  const [openSide, setOpenSide] = React.useState<'right' | 'left' | null>(null);
  const closeLineRef = React.useRef<() => void>(() => {});
  const closeLine = React.useCallback(() => {
    if (openLineNow === closeLineRef.current) openLineNow = null;
    setOpenSide(null);
    offset.value = withSpring(0, BACK);
    setDisplayOffset(0);
    // offset and its React twin are the same value, read on two threads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  closeLineRef.current = closeLine;
  const openLine = React.useCallback((side: 'right' | 'left', to: number) => {
    // Only one line is open anywhere, so opening this one puts the last away.
    closeOpenPeelLine();
    openLineNow = closeLineRef.current;
    setOpenSide(side);
    offset.value = withSpring(to, FOLD);
    setDisplayOffset(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A line that is open is put away when the list under it moves.
  React.useEffect(() => () => { if (openLineNow === closeLineRef.current) openLineNow = null; }, []);
  const hold = usePopHold();
  const holdBegin = React.useCallback(() => hold.begin(), [hold]);
  const holdPopNow = React.useCallback(() => hold.pop(), [hold]);
  const holdEnd = React.useCallback(() => hold.end(), [hold]);

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-8, 8])
    .failOffsetY([-16, 16])
    .onStart(() => {
      'worklet';
      popPressLetGo(sink, pulled);
      runOnJS(holdEnd)();
      runOnJS(closeLine)();
    })
    .onUpdate((event) => {
      'worklet';
      const next = event.translationX > 0 ? (onSwipeRight ? event.translationX : 0) : onSwipeLeft ? event.translationX : 0;
      const cap = peels ? POP_PEEL.maxPx : MAX;
      const clamped = Math.max(-cap, Math.min(cap, next));
      offset.value = clamped;
      runOnJS(syncDisplayOffset)(clamped);
    })
    .onEnd(() => {
      'worklet';
      const o = offset.value;
      if (peels) {
        // One sticker showing is armed: let go and it is done in one move.
        // Two showing and the line stays open, for a tap.
        const step = POP_PEEL.stepPx;
        const line = o > 0 ? lineRight.length : lineLeft.length;
        const far = Math.abs(o);
        // A sticker lands a lead ahead of the finger (PeelLine draws it by the
        // same sum), so what is armed is what can be seen.
        const shown = Math.min(line, Math.floor((far + POP_PEEL.leadPx) / step));
        if (shown >= 2) {
          runOnJS(openLine)(o > 0 ? 'right' : 'left', (o > 0 ? 1 : -1) * (step * 2 - POP_PEEL.leadPx));
          return;
        }
        if (shown === 1) {
          if (o > 0) runOnJS(fireRight)();
          else runOnJS(fireLeft)();
        }
        offset.value = withSpring(0, BACK);
        runOnJS(syncDisplayOffset)(0);
        return;
      }
      if (o >= TRIGGER) runOnJS(fireRight)();
      else if (o <= -TRIGGER) runOnJS(fireLeft)();
      offset.value = withTiming(0, { duration: 200 });
      runOnJS(syncDisplayOffset)(0);
    });

  // Raced (not composed simultaneously) against `pan`: whichever resolves
  // first wins and cancels the other, so a stationary hold arms the fill
  // while any real horizontal drag hands off to the swipe as before.
  const longPress = Gesture.LongPress()
    .enabled(!disabled && !!onLongPress)
    .minDuration(popRow ? POP_HOLD.ms : longPressMs)
    .maxDistance(LONG_PRESS_SLOP_PX)
    .onBegin(() => {
      'worklet';
      if (popRow) runOnJS(holdBegin)();
      else runOnJS(fireHoldStart)();
    })
    .onStart(() => {
      'worklet';
      if (popRow) runOnJS(holdPopNow)();
      runOnJS(fireLongPress)();
    })
    .onFinalize(() => {
      'worklet';
      if (popRow) runOnJS(holdEnd)();
      else runOnJS(fireHoldEnd)();
    });

  const composedGesture = onLongPress ? Gesture.Race(pan, longPress) : pan;

  const cardStyle = useAnimatedStyle(() => {
    const k = hold.shake.value;
    const up = hold.lift.value;
    const o = offset.value;
    // The pulled side lifts off the tray: the sticker leans about its far
    // edge, so the near edge comes up like a peeled corner.
    const fold = peels ? Math.max(-1, Math.min(1, o / POP_PEEL.stepPx)) * POP_PEEL.foldDeg : 0;
    return {
      transformOrigin: o > 0 ? 'right center' : 'left center',
      transform: [
        { translateX: o + k * POP_HOLD.shakePx },
        { translateY: -up * POP_HOLD.liftPx },
        { rotate: `${k * POP_HOLD.shakeDeg + fold * 0.18}deg` },
        { scale: 1 + up * (POP_HOLD.liftScale - 1) },
      ],
    };
  });

  React.useEffect(() => {
    const past = Math.abs(displayOffset) >= TRIGGER;
    // Arming clicks firm; pulling back under the line clicks softer (disarmed).
    if (past && !crossedTrigger.current) fireTick();
    else if (!past && crossedTrigger.current && displayOffset !== 0) select();
    crossedTrigger.current = past;
  }, [displayOffset, fireTick]);

  const abs = Math.abs(displayOffset);
  const active = abs >= TRIGGER;
  const cfg = displayOffset > 0 ? right : displayOffset < 0 ? left : undefined;

  // Underlay content (icon/label/direction) is fine to lag slightly on JS
  // state, but the underlay must *disappear* the instant offset.value
  // returns to 0 on the UI thread — retain the last-shown cfg/direction so
  // the opacity-driven unmount below never races an empty render.
  const lastEntryRef = React.useRef<{ cfg: SwipeConfig; positive: boolean } | undefined>(undefined);
  if (cfg) lastEntryRef.current = { cfg, positive: displayOffset > 0 };
  const entry = lastEntryRef.current;

  const underlayStyle = useAnimatedStyle(() => ({ opacity: offset.value !== 0 ? 1 : 0 }));

  // Pop: the sliding row covers the underlay with its box's own fill (the
  // row is otherwise see-through and the action showed under its icon), and
  // the underlay is an outlined sticker block.
  const boxFill = usePopBoxFill();
  const popInk = usePopInk();
  const night = !!usePopPage().night;
  const iconTone = entry && React.isValidElement(entry.cfg.icon)
    ? (entry.cfg.icon.props as { className?: string }).className
    : undefined;

  return (
    <View className={cn('relative overflow-hidden rounded-2xl', className)} {...props} style={[frame && !frame.flat ? FRAME_ROOM : null, props.style]}>
      {/* Only while the row is pulled or its line is open: a tray under every
          row at rest would be ninety hatch stripes and two buttons each. */}
      {peels && (displayOffset !== 0 || openSide !== null) && (
        <PeelLine
          pull={offset}
          commands={withClose(displayOffset >= 0 ? lineRight : lineLeft)}
          fromLeft={displayOffset >= 0}
          ink={popInk}
          night={night}
          radius={16}
          open={openSide !== null}
        />
      )}
      {!peels && entry && (
        <Animated.View
          style={[
            underlayStyle,
            frame && !frame.flat ? FRAME_UNDERLAY : null,
            boxFill
              ? {
                  borderWidth: 2,
                  borderColor: popInk,
                  borderRadius: 16,
                  // Pop: a bright sticker block, mint to finish, pink to remove.
                  backgroundColor: entry.positive ? POP_SWIPE_GO : POP_SWIPE_STOP,
                  opacity: active ? 1 : 0.85,
                }
              : null,
          ]}
          className={cn(
            'absolute inset-0 flex-row items-center rounded-2xl',
            active ? entry.cfg.activeBg : entry.cfg.bg,
            entry.positive ? 'justify-start pl-4' : 'justify-end pr-4'
          )}
          accessible={!!entry.cfg.label}
          accessibilityLabel={entry.cfg.label}
        >
          <View
            className="flex-row items-center gap-2"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            {entry.cfg.icon}
            {entry.cfg.label && (
              <Text
                numberOfLines={1}
                className={cn(
                  'text-sm font-semibold tracking-tight',
                  active ? 'text-white' : iconTone,
                  active ? 'opacity-100' : 'opacity-70'
                )}
                style={boxFill ? { color: popInk, opacity: 1, fontWeight: '800', paddingRight: 2 } : undefined}
              >
                {entry.cfg.label}
              </Text>
            )}
          </View>
        </Animated.View>
      )}
      <GestureDetector gesture={composedGesture}>
        {frame ? (
          // A Home row sticker: the sliding layer carries the sticker itself
          // (outline, fill, corners, drop, pill), so the whole sticker slides
          // off a mint block of the same size.
          <Animated.View style={cardStyle}>
            <PopRowFace frame={frame} press={press}>
              {children}
              {openSide !== null && <LineCatch onPress={closeLine} />}
            </PopRowFace>
          </Animated.View>
        ) : (
          <Animated.View style={[cardStyle, boxFill ? { backgroundColor: boxFill, borderRadius: 16, overflow: 'hidden' } : null]}>
            {children}
            {openSide !== null && <LineCatch onPress={closeLine} />}
          </Animated.View>
        )}
      </GestureDetector>
    </View>
  );
}

/**
 * While a line is open, a tap on the row itself only puts the line away: the
 * tap does nothing else (Hearth 8.2).
 */
function LineCatch({ onPress }: { onPress: () => void }) {
  return <Pressable accessibilityLabel="Close the commands" onPress={onPress} style={CATCH} />;
}
const CATCH = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
