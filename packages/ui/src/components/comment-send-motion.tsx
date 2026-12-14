// HOUP-920: the send move, taps and reply arrival for the phone's
// EntityComments (pick page "Sending a comment": send=A, tap=A, arrive=A).
// The values live in core comment-send.ts, shared with the web component.
//
// The fly moves the real new bubble: it starts at the text box (its top-left
// corner and width, as on web) and springs up into its row. Nothing is
// measured during the move. The newest comment always sits right above the
// box, BOX_GAP away, and the box reports its own size through onBoxLayout.
// (The first build drew a copy over the sheet from measured places. The
// keyboard and the sheet moved under it, and it landed in the wrong place.)
// In the sheet the list clips its rows, so there the bubble rises out from
// behind the box's top edge.
import * as React from 'react';
import { type LayoutChangeEvent, type LayoutRectangle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { COMMENT_SEND, commentFlyAt, playSound, springPhysics, type EntityComment, type SendRect } from '@homeup/core';
import * as haptics from '../lib/haptics';

const FLY = springPhysics(COMMENT_SEND.fly);
const PRESS = springPhysics(COMMENT_SEND.press);
/** The box's top margin (mt-3.5) and the list's row gap (gap-2): the newest bubble's place is known from the box. */
const BOX_GAP = 14;
const ROW_GAP = 8;

export interface CommentSendState {
  /** A fresh 'sent' row laid out: its fly has started. */
  sentLaidOut: (height: number) => void;
  /** The text box's size and place in the box row, where a sent bubble starts. */
  input: React.MutableRefObject<LayoutRectangle | null>;
  /** Each row's y in the list, for scrolling to a comment a push opened. */
  rowY: (id: string, y: number) => void;
  /** Someone else's reply laid out. */
  arrived: () => void;
  played: React.MutableRefObject<Set<string>>;
  reduce: boolean;
  /** The sheet: the list also rises by the new row (see sentLaidOut). */
  pinBox: boolean;
}

/**
 * The send move for one comments box. `onBoxLayout` goes on the text box's
 * wrapper. `pinBox` lists (the sheet) move up as a new comment comes in;
 * inline lists push the box down instead.
 */
export function useCommentSend({
  pinBox,
  onSent,
  onArrived,
  onRowY,
}: {
  pinBox: boolean;
  onSent: () => void;
  onArrived: () => void;
  onRowY: (id: string, y: number) => void;
}) {
  const reduce = useReducedMotion();
  const input = React.useRef<LayoutRectangle | null>(null);
  const onBoxLayout = React.useCallback((e: LayoutChangeEvent) => {
    input.current = e.nativeEvent.layout;
  }, []);
  const played = React.useRef(new Set<string>());
  const press = useSharedValue(1);
  const shift = useSharedValue(0);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));
  const shiftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: shift.value }] }));
  const timers = React.useRef(new Set<ReturnType<typeof setTimeout>>());
  React.useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearTimeout);
  }, []);
  const later = React.useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  }, []);

  // The Send button dips while the finger is down and springs back on send.
  const pressIn = React.useCallback(() => {
    press.value = withTiming(COMMENT_SEND.pressScale, { duration: 60 });
  }, [press]);
  const pressSend = React.useCallback(() => {
    haptics.tick();
    playSound('comment.send');
    press.value = withSequence(withTiming(COMMENT_SEND.pressScale, { duration: 40 }), withSpring(1, PRESS));
  }, [press]);

  const sentLaidOut = React.useCallback(
    (height: number) => {
      later(() => {
        haptics.commit();
        playSound('comment.land');
      }, COMMENT_SEND.landHapticMs);
      if (!pinBox) return;
      // The rows above jump up as the list grows or scrolls: start them
      // where they were and let them rise on the spring.
      if (!reduce) {
        shift.value = height + ROW_GAP;
        shift.value = withSpring(0, FLY);
      }
      onSent();
    },
    [pinBox, reduce, shift, onSent, later],
  );

  const state: CommentSendState = React.useMemo(
    () => ({ sentLaidOut, input, rowY: onRowY, arrived: onArrived, played, reduce, pinBox }),
    [sentLaidOut, onRowY, onArrived, reduce, pinBox],
  );
  return { onBoxLayout, pressStyle, shiftStyle, pressIn, pressSend, state };
}

/** One comment in the list: a fresh one plays its move once. */
export function CommentMotionRow({
  comment,
  rowKey,
  state,
  children,
}: {
  comment: EntityComment;
  rowKey: string;
  state: CommentSendState;
  children: React.ReactNode;
}) {
  const [kind] = React.useState<EntityComment['fresh']>(() =>
    comment.fresh && !state.played.current.has(rowKey) ? comment.fresh : undefined,
  );
  const v = useSharedValue(kind ? 0 : 1);
  const fade = useSharedValue(kind === 'sent' ? 0 : 1);
  const turn = useSharedValue(0);
  // The sent bubble's start (the text box) and end (its row), in the row's own frame.
  const from = useSharedValue<SendRect | null>(null);
  const to = useSharedValue<SendRect | null>(null);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (kind) state.played.current.add(rowKey);
  }, [kind, rowKey, state]);

  // Someone else's reply: in from the left, then a small wiggle and a tap.
  React.useEffect(() => {
    if (kind !== 'arrived') return;
    playSound('comment.arrive');
    if (state.reduce) {
      v.value = withTiming(1, { duration: 150 });
      return;
    }
    v.value = withSpring(1, FLY);
    const [, ...steps] = COMMENT_SEND.wiggleDeg;
    const each = COMMENT_SEND.wiggleMs / steps.length;
    turn.value = withDelay(COMMENT_SEND.wiggleDelayMs, withSequence(...steps.map((d) => withTiming(d, { duration: each }))));
    const t = setTimeout(haptics.tick, COMMENT_SEND.wiggleDelayMs);
    return () => clearTimeout(t);
  }, [kind, state.reduce, v, turn]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { y, width, height } = e.nativeEvent.layout;
    state.rowY(comment.id, y);
    if (kind !== 'sent' && kind !== 'arrived') return;
    if (started.current) return;
    started.current = true;
    if (kind === 'arrived') return state.arrived();
    const box = state.input.current;
    v.value = 0;
    if (state.reduce || !box) {
      v.value = 1;
      fade.value = withTiming(1, { duration: 150 });
    } else {
      // The text box sits under this row, BOX_GAP below its bottom edge. In
      // the sheet the whole list also starts lower by the new row (it rises on
      // the same spring), so the row's own start leaves that out.
      const lift = state.pinBox ? height + ROW_GAP : 0;
      from.value = { x: box.x, y: height + BOX_GAP + box.y - lift, width: box.width, height: box.height };
      to.value = { x: 0, y: 0, width, height };
      fade.value = withTiming(1, { duration: COMMENT_SEND.flyFadeMs });
      v.value = withSpring(1, FLY);
    }
    state.sentLaidOut(height);
  };

  const style = useRowStyle(kind, v, fade, turn, from, to, state.reduce);
  return (
    <Animated.View onLayout={onLayout} style={style}>
      {children}
    </Animated.View>
  );
}

function useRowStyle(
  kind: EntityComment['fresh'],
  v: SharedValue<number>,
  fade: SharedValue<number>,
  turn: SharedValue<number>,
  from: SharedValue<SendRect | null>,
  to: SharedValue<SendRect | null>,
  reduce: boolean,
) {
  return useAnimatedStyle(() => {
    if (kind === 'arrived') {
      if (reduce) return { opacity: v.value };
      return {
        opacity: Math.min(1, v.value * COMMENT_SEND.arriveOpacityRate),
        transform: [{ translateX: COMMENT_SEND.arriveFromPx * (1 - v.value) }, { rotate: `${turn.value}deg` }],
      };
    }
    if (kind !== 'sent') return {};
    const opacity = COMMENT_SEND.flyOpacityFrom + (1 - COMMENT_SEND.flyOpacityFrom) * fade.value;
    const a = from.value;
    const b = to.value;
    // Until its first layout the row waits unseen (the reduced path skips the fly).
    if (!a || !b) return { opacity: v.value >= 1 ? opacity : 0 };
    // The fly's rect at this point of the spring (top-left corner and width,
    // as on web), drawn by moving the row and scaling it about its centre.
    const p = commentFlyAt(a, b, v.value);
    const scale = p.width / b.width;
    return {
      opacity,
      borderRadius: p.radius,
      overflow: 'hidden' as const,
      transform: [
        { translateX: p.x + (p.width - b.width) / 2 },
        { translateY: p.y + (b.height * scale - b.height) / 2 },
        { scale },
      ],
    };
  });
}
