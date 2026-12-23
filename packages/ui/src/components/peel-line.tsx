// Pop: the command line a peeled row shows (Guy's pick "swipe" A,
// 2026-12-07). His idea: "sliding from certain sides will peel the
// appropriate side to a new command line under it".
//
// A line-by-line port of the mock (30-phone.js swipeOpen, cmdPut, cmdShow,
// cmdsSet, stampCmd; numbers in core POP_PEEL_FOLD). The tray is the row's
// place: an outlined, hatched block under the sticker. Each command lands on
// it with a spring as the fold uncovers it, and pops away as the fold comes
// back over it. One showing, pulled past the arming line, is armed: it grows and turns. Done is stamped in
// the middle of the place when it is chosen.
//
// This file draws the tray and the commands. The fold itself, and what a
// release means, are in swipe-actions.tsx.
import * as React from 'react';
import { View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { POP_LIFT, POP_PEEL_FOLD, springPhysics, type PopLook } from '@homeup/core';
import { PopHatch } from './pop-hatch';
import { InkDust } from './ink-dust';
import { useRedrawOnScreen } from '../lib/redraw-on-screen';
import { PopMoveSticker, type PopMoveKind } from './pop-move-sticker';
import { useStillMotion } from '../theme/theme-provider';
import { useTouchLayer } from '../primitives/touch-layer';

export interface PeelCommand {
  /** A stable name for the move, so other parts find it without reading its label (the Graphite tray finds 'later'). */
  id?: 'later';
  /** One word, the way the stickers in the mocks are lettered. */
  label: string;
  /** What it does. The line closes either way. */
  onPress: () => void;
  /**
   * What the peel runs instead, when its own move already shows the result (Done's stamp):
   * `onPress` stays the plain swipe's, with the row's own exit.
   */
  onPeel?: () => void;
  /** Which of the picked move stickers it is: it sets the colour. Done is stamped when chosen. */
  kind?: PopMoveKind;
  /** The mark before the word, drawn in the given colour. */
  icon?: (colour: string) => React.ReactNode;
}

const P = POP_PEEL_FOLD;
const IN = springPhysics(P.cmdIn);
const OUT = springPhysics(P.cmdOut);
const ARM = springPhysics(P.cmdArm);
const HOP = springPhysics(P.stampHop);
const OUT_Q = Easing.out(Easing.quad);

/** The peel's state, shared by the row (swipe-actions.tsx) and its line. */
export interface PeelState {
  /** How far the fold has come in from the pulled side, px. */
  fold: SharedValue<number>;
  /** Which commands show, one bit each. */
  shown: SharedValue<number>;
  /** 1 once the pull is long enough that a let-go does the first command (POP_PEEL_FOLD.armPx). */
  armed: SharedValue<number>;
  /** Each command's far edge, measured from the pulled side, px. Empty until laid out. */
  edges: SharedValue<number[]>;
  /** The chosen command, stamped on its place; -1 while none is. */
  chosen: SharedValue<number>;
  /** Which way the row is pulled: 1 right, -1 left, 0 at rest. Each side's line answers only to its own. */
  side: SharedValue<number>;
  /** 1 while the line rests open for a tap. */
  parked: SharedValue<number>;
  /** The tray's width, px. */
  width: SharedValue<number>;
}

export interface PeelLineProps {
  state: PeelState;
  /** The commands for this side, in the order they land. */
  commands: PeelCommand[];
  /** True when the pull is to the right, so the line sits on the left. */
  fromLeft: boolean;
  /** The side this line answers to (1 right, -1 left). Both lines can be drawn ahead, at touch-down. */
  forSide: number;
  ink: string;
  look: PopLook;
  /** Taps only count once the line is open. */
  open: boolean;
  /** A tap on a command of an open line. */
  onChoose: (at: number) => void;
  /** The chosen command's stamp hits its place. */
  onHit: (at: number) => void;
}

/** Which commands show for a fold: each lands `landPx` past its edge and leaves within `leavePx` of it. */
export function peelShown(fold: number, edges: readonly number[], was: number): number {
  'worklet';
  let mask = 0;
  for (let i = 0; i < edges.length; i++) {
    const on = (was >> i) & 1;
    if (fold >= edges[i] + (on ? P.leavePx : P.landPx)) mask |= 1 << i;
  }
  return mask;
}

export function PeelLine({ state, commands, fromLeft, forSide, ink, look, open, onChoose, onHit }: PeelLineProps) {
  const { fold, shown, edges, chosen, width, side, parked } = state;
  // This line's own measured edges: copied to the row's when its side is the one pulled.
  const mine = useSharedValue<number[]>([]);
  const boxes = React.useRef<{ x: number; width: number }[]>([]);
  const noteBox = React.useCallback(
    (at: number, e: LayoutChangeEvent) => {
      const { x, width: w } = e.nativeEvent.layout;
      boxes.current[at] = { x, width: w };
      const all = commands.map((_, i) => boxes.current[i]);
      if (all.some((b) => !b) || !width.value) return;
      // The mock's `_edge`: how far in from the pulled side the command ends.
      mine.value = all.map((b) => (fromLeft ? b.x + b.width : width.value - b.x));
    },
    [commands, mine, fromLeft, width]
  );
  // Pulled this way (or measured while it is): the row's edges are this line's.
  useAnimatedReaction(
    () => (side.value === forSide ? mine.value : null),
    (list) => {
      if (list && list.length > 0 && edges.value !== list) edges.value = list;
    }
  );
  // Only the pulled side's line shows. Worked out again after each redraw (see redraw-on-screen.ts).
  const { drawn, onScreen } = useRedrawOnScreen();
  React.useEffect(() => onScreen(), [open, onScreen]);
  // Over the sticker only while the line rests open (`parked`, on the UI thread): a chosen command
  // closes it at once, so nothing rides back over the row as it closes.
  const gate = useAnimatedStyle(() => ({
    opacity: drawn.value >= 0 && side.value === forSide ? 1 : 0,
    zIndex: open && parked.value ? 2 : 0,
  }), [open]);
  // The commands that show follow the fold as it springs (the finger's own pull sets them in swipe-actions.tsx).
  useAnimatedReaction(
    // Not before the edges are known: an empty list would say nothing shows while the pull (which
    // works from a guess until then) says something does, and the two would fight (Mine flickered).
    () => (side.value !== forSide || chosen.value >= 0 || edges.value.length === 0 ? -1 : peelShown(fold.value, edges.value, shown.value)),
    (mask) => {
      if (mask < 0) return;
      // While the line rests open nothing leaves: the measured edges can come in after the pull
      // (a busy phone) and move the line out past them, and on the way a command the guess showed
      // would drop and come back (Mine flickered, film 848e). The mock works out its line from the
      // real edges at once, so its commands never drop there either.
      const next = parked.value ? mask | shown.value : mask;
      if (next !== shown.value) shown.value = next;
    }
  );
  return (
    // On the tray under the sticker, as the mock has it, so the sticker covers the commands as it
    // goes back down. Over it only while the line is open, so a tap reaches the commands there
    // (the open line leaves them uncovered, so nothing shows a difference).
    <Animated.View
      pointerEvents={open ? 'box-none' : 'none'}
      onLayout={(e) => {
        width.value = e.nativeEvent.layout.width;
        onScreen();
      }}
      style={[gate, {
        position: 'absolute',
        top: 0,
        bottom: 3,
        left: 0,
        right: 0,
        // The tray's own padding inside its 2.5 outline, so a command's box is measured from the tray's edge.
        paddingHorizontal: 9 + 2.5,
        flexDirection: fromLeft ? 'row' : 'row-reverse',
        alignItems: 'center',
        gap: P.cmdGapPx,
      }]}
    >
      {commands.map((command, at) => (
        <CommandSticker
          key={command.label}
          command={command}
          at={at}
          state={state}
          fromLeft={fromLeft}
          forSide={forSide}
          ink={ink}
          look={look}
          onPress={open ? () => onChoose(at) : undefined}
          onBox={noteBox}
          onHit={onHit}
        />
      ))}
    </Animated.View>
  );
}

/** The place a peeled row shows: outlined and hatched, under the sticker. */
export function PeelTray({ state, ink, look, corners, reachPx = 0 }: {
  state: PeelState;
  ink: string;
  look: PopLook;
  /** The row's place's corners (HOUP-774): a row in a group slice is square where the slice is. */
  corners?: ViewStyle;
  /** How much wider than the row the tray is drawn (its place in a card): the peel still works on the row's width. */
  reachPx?: number;
}) {
  useTouchLayer('peel-tray');
  return (
    <View
      pointerEvents="none"
      onLayout={(e) => (state.width.value = e.nativeEvent.layout.width - reachPx)}
      style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderWidth: 2.5, borderColor: ink, borderRadius: P.cornerPx, overflow: 'hidden' }, corners]}
    >
      <PopHatch look={look} />
    </View>
  );
}

function CommandSticker({
  command,
  at,
  state,
  fromLeft,
  forSide,
  ink,
  look,
  onPress,
  onBox,
  onHit,
}: {
  command: PeelCommand;
  at: number;
  state: PeelState;
  fromLeft: boolean;
  forSide: number;
  ink: string;
  look: PopLook;
  onPress?: () => void;
  onBox: (at: number, e: LayoutChangeEvent) => void;
  onHit: (at: number) => void;
}) {
  const { shown, armed, chosen, width, side } = state;
  const still = useStillMotion();
  /** The mock's `_t` (landed), `_a` (armed), and the stamp's clock, hop and settle. */
  const t = useSharedValue(0);
  const a = useSharedValue(0);
  const st = useSharedValue(0);
  const hop = useSharedValue(0);
  const settle = useSharedValue(0);
  const from = useSharedValue({ s: 1, r: 0 });
  const box = useSharedValue({ x: 0, w: 0 });
  // Worked out again once it is on the screen: a spring that ran out before then is not lost.
  const { drawn, onScreen } = useRedrawOnScreen();
  const [dust, setDust] = React.useState(false);
  const rot = P.cmdTiltDeg[at % P.cmdTiltDeg.length];
  useAnimatedReaction(
    () =>
      side.value !== forSide
        ? { on: 0, armed: 0, me: false, other: false }
        : { on: (shown.value >> at) & 1, armed: shown.value === 1 && armed.value && at === 0 ? 1 : 0, me: chosen.value === at, other: chosen.value >= 0 && chosen.value !== at },
    (now, was) => {
      if (was && now.on === was.on && now.armed === was.armed && now.me === was.me && now.other === was.other) return;
      if (now.me) {
        if (was?.me) return;
        // stampCmd: the chosen command hops to the middle of the place and is stamped there.
        from.value = { s: 1 + P.armGrow * a.value, r: rot * 0.35 + (P.armTiltDeg - rot * 0.35) * a.value };
        t.value = 1;
        hop.value = still ? 1 : withSpring(1, HOP);
        settle.value = 0;
        st.value = still
          ? 1
          : withTiming(1, { duration: P.stampMs, easing: Easing.linear }, (done) => {
              if (!done) return;
              settle.value = withTiming(1, { duration: P.stampSettleMs, easing: OUT_Q });
              runOnJS(setDust)(true);
              runOnJS(onHit)(at);
            });
        if (still) runOnJS(onHit)(at);
        return;
      }
      if (now.other) {
        // The others pop away as the rest of the sticker comes off.
        t.value = still ? 0 : withSpring(0, OUT);
        return;
      }
      if (!was || now.on !== was.on) t.value = still ? now.on : withSpring(now.on, now.on ? IN : OUT);
      if (!was || now.armed !== was.armed) a.value = still ? now.armed : withSpring(now.armed, ARM);
    },
    [at, rot, still, onHit, forSide]
  );
  const style = useAnimatedStyle(() => {
    // Read so the style is worked out again once the sticker is on the screen.
    if (drawn.value < 0) return {};
    const tv = t.value;
    if (chosen.value === at && side.value === forSide) {
      const k = st.value;
      const up = Math.min(1, k / P.stampUpAt);
      const dn = Math.max(0, (k - P.stampUpAt) / (1 - P.stampUpAt));
      const eUp = 1 - (1 - up) * (1 - up);
      const eDn = dn * dn;
      let s = k < P.stampUpAt ? from.value.s + (P.stampUp - from.value.s) * eUp : P.stampUp + (P.stampDown - P.stampUp) * eDn;
      if (settle.value > 0) {
        const q = settle.value;
        s = q < 0.55 ? P.stampDown + (P.stampOver - P.stampDown) * (q / 0.55) : P.stampOver + (1 - P.stampOver) * ((q - 0.55) / 0.45);
      }
      // To the middle of the place, from its own middle.
      const x1 = width.value / 2 - (box.value.x + box.value.w / 2);
      return {
        opacity: 1,
        zIndex: 2,
        transform: [{ translateX: x1 * hop.value }, { rotate: `${from.value.r + (P.stampTiltDeg - from.value.r) * k}deg` }, { scale: s }],
      };
    }
    const av = a.value;
    return {
      opacity: Math.min(1, Math.max(0, tv * 3)),
      transform: [
        { rotate: `${rot * 3 + (rot * 0.35 - rot * 3) * tv + (P.armTiltDeg - rot * 0.35) * av}deg` },
        { scale: (P.cmdFromScale + (1 - P.cmdFromScale) * tv) * (1 + P.armGrow * av) },
      ],
    };
  }, [at, rot, forSide]);
  const dropStyle = useAnimatedStyle(() => {
    if (drawn.value < 0) return {};
    // The drop grows with the landing (the mock's --sh), and springs out under the stamp.
    let sh = Math.min(1.25, Math.max(0, t.value));
    if (chosen.value === at && side.value === forSide) {
      const k = st.value;
      sh = settle.value > 0 ? settle.value : k < P.stampUpAt ? 1 + 1.4 * (k / P.stampUpAt) : 2.4 * (1 - (k - P.stampUpAt) / (1 - P.stampUpAt));
    }
    return { transform: [{ translateX: P.cmdDrop[0] * sh }, { translateY: P.cmdDrop[1] * sh }] };
  }, [at, forSide]);
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  // The first command turns about a point near its pulled-side end, the way the mock's does.
  const origin = at === 0 ? (fromLeft ? '18% 55%' : '82% 55%') : 'center';
  return (
    <Animated.View
      style={[style, { transformOrigin: origin }]}
      onLayout={(e) => {
        const l = e.nativeEvent.layout;
        box.value = { x: l.x, w: l.width };
        setSize({ width: l.width, height: l.height });
        onBox(at, e);
        onScreen();
      }}
    >
      <PopMoveSticker
        kind={command.kind ?? (at === 0 ? 'done' : 'more')}
        label={command.label}
        icon={command.icon}
        ink={ink}
        look={look}
        size="cmd"
        onPress={onPress}
        dropStyle={dropStyle}
      />
      {dust && size.width > 0 ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: size.width, height: size.height }}>
          <InkDust width={size.width} height={size.height} colour={ink} shape={{ ...POP_LIFT.dust, count: P.stampDust }} />
        </View>
      ) : null}
    </Animated.View>
  );
}
