// HOUP-68: native port of apps/web/src/components/ui/swipe-actions.tsx
// (Hearth M3: right=complete/left=snooze). The web version hand-rolls pointer
// tracking because the browser gives no gesture primitive; on native,
// react-native-gesture-handler's `Gesture.Pan` + Reanimated own the tracking,
// threshold-crossing tick() haptic, and the clamp/spring-back.
import * as React from 'react';
import { Text, View, type ViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { cn } from '../lib/cn';
import { select, tick } from '../lib/haptics';
import { popPressLetGo, usePopPress } from '../primitives/pop-press';
import { usePopBoxFill, usePopInk, usePopRowFrame } from '../theme/sketch';
import { PopRowFace } from './pop-row-face';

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
}

const TRIGGER = 72; // px past which the action fires on release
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
  className,
  ...props
}: SwipeActionsProps) {
  const offset = useSharedValue(0);
  const [displayOffset, setDisplayOffset] = React.useState(0);
  const crossedTrigger = React.useRef(false);

  const syncDisplayOffset = React.useCallback((value: number) => setDisplayOffset(value), []);
  const fireTick = React.useCallback(() => tick(), []);
  const fireRight = React.useCallback(() => onSwipeRight?.(), [onSwipeRight]);
  const fireLeft = React.useCallback(() => onSwipeLeft?.(), [onSwipeLeft]);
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

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-8, 8])
    .failOffsetY([-16, 16])
    .onStart(() => {
      'worklet';
      popPressLetGo(sink, pulled);
    })
    .onUpdate((event) => {
      'worklet';
      const next = event.translationX > 0 ? (onSwipeRight ? event.translationX : 0) : onSwipeLeft ? event.translationX : 0;
      const clamped = Math.max(-MAX, Math.min(MAX, next));
      offset.value = clamped;
      runOnJS(syncDisplayOffset)(clamped);
    })
    .onEnd((event) => {
      'worklet';
      const o = offset.value;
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
    .minDuration(longPressMs)
    .maxDistance(LONG_PRESS_SLOP_PX)
    .onBegin(() => {
      'worklet';
      runOnJS(fireHoldStart)();
    })
    .onStart(() => {
      'worklet';
      runOnJS(fireLongPress)();
    })
    .onFinalize(() => {
      'worklet';
      runOnJS(fireHoldEnd)();
    });

  const composedGesture = onLongPress ? Gesture.Race(pan, longPress) : pan;

  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));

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
  const iconTone = entry && React.isValidElement(entry.cfg.icon)
    ? (entry.cfg.icon.props as { className?: string }).className
    : undefined;

  return (
    <View className={cn('relative overflow-hidden rounded-2xl', className)} {...props} style={[frame && !frame.flat ? FRAME_ROOM : null, props.style]}>
      {entry && (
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
            </PopRowFace>
          </Animated.View>
        ) : (
          <Animated.View style={[cardStyle, boxFill ? { backgroundColor: boxFill, borderRadius: 16, overflow: 'hidden' } : null]}>{children}</Animated.View>
        )}
      </GestureDetector>
    </View>
  );
}
