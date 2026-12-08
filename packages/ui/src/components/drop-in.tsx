// Hearth §8 "Drop in": a row just added from the item sheet arrives with a
// coral dot that falls into its leading slot, then the row pops in where it
// landed. Wrap the row and pass its id; it plays once per id (core
// takeDropIn), only while `when` holds, and never under still motion.
// Numbers come from core's touches.ts. Web twin:
// apps/web/src/components/ui/drop-in.tsx.
//
// Under Pop the row is slapped on instead (core POP_SLAP): the sticker comes
// down from a little above its place, tilted, hits, and squashes. A new
// to-do's `when` can also come from core's wasJustAdded (the Add sheet).
import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { DROP_IN_DOT, DROP_IN_DOT_MS, DROP_IN_FALL, DROP_IN_KEYS, DROP_IN_LAND_X, DROP_IN_POP_MS, POP_SLAP, clearPendingAdd, dropInTaken, springPhysics, takeDropIn } from '@homeup/core';
import { PopRowFrameContext, usePopRowFrame } from '../theme/sketch';
import { bringPopPlaceIntoView, endPopSlap, flyPopSticker, takePopSlap } from './pop-lift';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import * as haptics from '../lib/haptics';

const AT = [...DROP_IN_KEYS.at];
const SCALE = [...DROP_IN_KEYS.scale];
const OPACITY = [...DROP_IN_KEYS.opacity];
const WHOLE = DROP_IN_DOT_MS + DROP_IN_POP_MS;
/** Where the dot lands and the pop starts, as a share of the whole. */
const LAND = DROP_IN_DOT_MS / WHOLE;

export interface DropInProps extends ViewProps {
  /** The row's id: each id drops in once. */
  id: string;
  /** The row was just added. */
  when: boolean;
}

const SLAP_WHOLE = POP_SLAP.flyMs + POP_SLAP.hitMs + POP_SLAP.squashMs;
const SLAP_FLY = POP_SLAP.flyMs / SLAP_WHOLE;
const SLAP_HIT = (POP_SLAP.flyMs + POP_SLAP.hitMs) / SLAP_WHOLE;
const { fromPx: S_PX, fromScale: S_SCALE, fromTiltDeg: S_TILT, hitTiltDeg: S_HIT_TILT, squashX: S_QX, squashY: S_QY, fadeBy: S_FADE } = POP_SLAP;

export function DropIn(props: DropInProps) {
  return useThemeMaterial().pop ? <SlapIn {...props} /> : <DotDropIn {...props} />;
}

/**
 * Pop's slap. The row rests as plain React style and the animated style only
 * moves it, answering "at rest" until the slap is set going after mount, so
 * a later redraw can never put the row back to a first frame that was hidden.
 */
function SlapIn(props: DropInProps) {
  const still = useStillMotion();
  // From the Add sheet: the sheet is held open with its field measured, and the sticker flies from there.
  const [from] = React.useState(() => (props.when && !still ? takePopSlap(props.id) : null));
  return from ? <SlapFromField {...props} from={from} /> : <SlapDown {...props} />;
}

const ROOM = springPhysics(POP_SLAP.field.room);

/**
 * The picked slap: the row's place is closed and the row hidden while a copy
 * of it lifts off the field, flies over and is slapped on (the host in
 * pop-lift.tsx draws the copy above the sheet). The place opens under it on
 * the way. Once it has settled the row is a plain view again.
 */
function SlapFromField({ id, from, style, children, when: _when, ...props }: DropInProps & { from: NonNullable<ReturnType<typeof takePopSlap>> }) {
  const frame = usePopRowFrame();
  const [rest, setRest] = React.useState(false);
  const wrap = React.useRef<View>(null);
  const tall = useSharedValue(0);
  const room = from.room;
  const started = React.useRef(false);
  // Takes the flying copy off the page, once the row itself is drawn.
  const copyGone = React.useRef<(() => void) | null>(null);
  const start = (height: number) => {
    if (started.current || height <= 0) return;
    started.current = true;
    takeDropIn(id);
    tall.value = height;
    wrap.current?.measureInWindow((x, y, width) => {
      const moved = bringPopPlaceIntoView(y);
      // A row sticker keeps room for its drop: the sticker itself is inside it (SwipeActions' FRAME_ROOM).
      const sits = !!frame && !frame.flat;
      const to = sits ? { x: x + 1, y: y + 1 - moved, width: width - 4, height: height - 5 } : { x, y: y - moved, width, height };
      const flying = flyPopSticker({
        from: from.rect,
        to,
        frame,
        node: <PopRowFrameContext.Provider value={frame ? { ...frame, flat: true } : null}>{children}</PopRowFrameContext.Provider>,
        onLifted: () => {
          from.release();
          room.value = withDelay(POP_SLAP.field.roomWaitMs, withSpring(1, ROOM));
        },
        onLand: () => clearPendingAdd(id),
        onDone: (drawn) => {
          copyGone.current = drawn;
          setRest(true);
          endPopSlap(id);
        },
      });
      if (!flying) {
        from.release();
        clearPendingAdd(id);
        setRest(true);
        endPopSlap(id);
      }
    });
  };
  // The row is measured as it is committed, not when its layout event reaches a
  // busy JS thread: the sheet must not wait for the page behind it to draw.
  const copy = React.useRef<View>(null);
  React.useLayoutEffect(() => {
    copy.current?.measure((_x, _y, _w, height) => start(height));
    // Once, at the commit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const slot = useAnimatedStyle(() => {
    const f = Math.max(0, Math.min(1, room.value));
    return { height: tall.value * f };
  });
  if (rest) {
    return (
      <View
        key="rest"
        style={style}
        {...props}
        onLayout={(e) => {
          props.onLayout?.(e);
          // Drawn: a frame later the flying copy can go.
          const gone = copyGone.current;
          copyGone.current = null;
          if (gone) requestAnimationFrame(gone);
        }}
      >
        {children}
      </View>
    );
  }
  return (
    <Animated.View key="slot" ref={wrap} collapsable={false} style={[style, { overflow: 'hidden' }, slot]} {...props}>
      <View ref={copy} collapsable={false} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 }} onLayout={(e) => start(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  );
}

function SlapDown({ id, when, style, children, ...props }: DropInProps) {
  const still = useStillMotion();
  // A row that has had its slap and is drawn again (its place went from open to plain) is not new.
  const fresh = React.useRef(when && !still && !dropInTaken(id)).current;
  const [hidden, setHidden] = React.useState(fresh);
  const t = useSharedValue(1);
  React.useEffect(() => {
    if (!fresh) return;
    if (!takeDropIn(id)) {
      setHidden(false);
      return;
    }
    t.value = 0;
    t.value = withTiming(1, { duration: SLAP_WHOLE, easing: Easing.linear });
    // The slap's first frame is clear too, so the row is shown a frame later, once the slap holds it.
    const show = requestAnimationFrame(() => setHidden(false));
    const hit = setTimeout(() => haptics.pop(), POP_SLAP.flyMs + POP_SLAP.hitMs);
    return () => {
      cancelAnimationFrame(show);
      clearTimeout(hit);
    };
  }, [fresh, id, t]);
  const row = useAnimatedStyle(() => {
    const p = t.value;
    if (p >= 1) return { opacity: 1, transform: [{ translateY: 0 }, { rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] };
    if (p < SLAP_FLY) {
      const u = p / SLAP_FLY;
      const f = u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) * (2 - 2 * u) / 2;
      return {
        opacity: Math.min(1, u / S_FADE),
        transform: [{ translateY: -S_PX * (1 - f) }, { rotate: `${S_TILT + (S_HIT_TILT - S_TILT) * f}deg` }, { scaleX: S_SCALE }, { scaleY: S_SCALE }],
      };
    }
    if (p < SLAP_HIT) {
      const h = (p - SLAP_FLY) / (SLAP_HIT - SLAP_FLY);
      const k = S_SCALE + (1 - S_SCALE) * h * h;
      return { opacity: 1, transform: [{ translateY: 0 }, { rotate: `${S_HIT_TILT * (1 - h)}deg` }, { scaleX: k }, { scaleY: k }] };
    }
    const q = (p - SLAP_HIT) / (1 - SLAP_HIT);
    return {
      opacity: 1,
      transform: [
        { translateY: 0 },
        { rotate: '0deg' },
        { scaleX: interpolate(q, [0, 0.35, 1], [S_QX, 1 + (S_QX - 1) * 0.35, 1]) },
        { scaleY: interpolate(q, [0, 0.35, 1], [S_QY, 1 - (1 - S_QY) * 0.2, 1]) },
      ],
    };
  });
  return (
    <View style={[style, hidden ? { opacity: 0 } : null, fresh ? { zIndex: 1 } : null]} {...props}>
      <Animated.View style={row}>{children}</Animated.View>
    </View>
  );
}

function DotDropIn({ id, when, style, children, ...props }: DropInProps) {
  const still = useStillMotion();
  const t = useSharedValue(when && !still ? 0 : 1);
  React.useEffect(() => {
    if (when && !still && takeDropIn(id)) {
      t.value = 0;
      t.value = withTiming(1, { duration: WHOLE, easing: Easing.linear });
    } else {
      t.value = 1;
    }
  }, [id, when, still, t]);
  const row = useAnimatedStyle(() => {
    const p = Math.max(0, (t.value - LAND) / (1 - LAND));
    return { opacity: interpolate(p, AT, OPACITY), transform: [{ scale: interpolate(p, AT, SCALE) }] };
  });
  const dot = useAnimatedStyle(() => {
    const f = Math.min(1, t.value / LAND);
    return {
      opacity: t.value >= LAND ? 0 : interpolate(f, [0, 0.15, 1], [0, 1, 1]),
      transform: [{ translateY: -DROP_IN_FALL * (1 - f * f) }],
    };
  });
  return (
    <View style={style} {...props}>
      <Animated.View style={row}>{children}</Animated.View>
      <Animated.View
        pointerEvents="none"
        className="bg-primary"
        style={[
          { position: 'absolute', left: DROP_IN_LAND_X - DROP_IN_DOT / 2, top: '50%', marginTop: -DROP_IN_DOT / 2, width: DROP_IN_DOT, height: DROP_IN_DOT, borderRadius: DROP_IN_DOT / 2 },
          dot,
        ]}
      />
    </View>
  );
}
