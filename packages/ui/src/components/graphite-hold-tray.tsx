// Graphite's hold on a row (round 3 pick "lift + tray", HOUP-730; mock
// moves.js holdA, values in core GRAPHITE_HOLD). The held row lifts over a
// black dim, its edge light fades in, and a tray of round buttons rises under
// it (above it when there is no room). A button closes the tray, then does its
// move; a tap on the dim or Back puts the row down.
//
// One host, mounted once at the app's root (like PopLiftHost): a row asks it
// with openHoldTray(). The row stays hidden while its copy is up.
import * as React from 'react';
import { BackHandler, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, Easing, type SharedValue } from 'react-native-reanimated';
import { Check, Clock, CornerUpRight, Pencil, User } from '../icons';
import { GRAPHITE_COLORS, GRAPHITE_HOLD, GRAPHITE_SHADOWS, springPhysics } from '@homeup/core';
import { Text } from './text';
import { EdgeLight } from './edge-light';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { kitFaceStyle } from '../lib/kit-face';
import { useRedrawOnScreen } from '../lib/redraw-on-screen';
import * as haptics from '../lib/haptics';
import type { LiftAct } from './pop-lift';
import type { PeelCommand } from './peel-line';

export interface TrayAct {
  key: string;
  label: string;
  icon: (color: string) => React.ReactNode;
  /** Done wears the done colour (mock .tb3[data-a3="done"]). */
  done?: boolean;
  onPress: () => void;
}

export interface HoldTraySpec {
  /** Where the row is, in the window. */
  rect: { x: number; y: number; width: number; height: number };
  /** The row, drawn again on the lifted copy. */
  node: React.ReactNode;
  acts: TrayAct[];
  /** The section whose hue lights the lifted row. */
  sectionId: string;
  /** The tray is down again; the row shows. */
  onClosed: () => void;
}

/**
 * The tray's four buttons from a row's lift moves (the ones Pop shows around
 * a lifted row): Done, Tomorrow, Edit, Assign, as the mock letters them. Edit
 * and Assign both open the row's sheet (its More move), where Who is set; the
 * mock's Assign opens the sheet too.
 *
 * Later (pick a date) comes after Tomorrow when the row's swipe line has it, as Pop's line does
 * (Tomorrow, then Later): Graphite's swipe runs only a side's first move, so the tray is where a
 * row reaches it. The mock had no Later; its four buttons keep their order.
 */
export function trayActsFrom(acts: readonly LiftAct[], lines: readonly PeelCommand[] = []): TrayAct[] {
  const by = (key: string) => acts.find((a) => a.key === key);
  const out: TrayAct[] = [];
  const done = by('done');
  if (done) out.push({ key: 'done', label: 'Done', done: true, icon: (c) => <Check size={GRAPHITE_HOLD.tray.icon} strokeWidth={2.6} color={c} />, onPress: done.onOwn ?? done.onPress });
  const later = by('tomorrow');
  if (later) out.push({ key: 'tomorrow', label: 'Tomorrow', icon: (c) => <CornerUpRight size={GRAPHITE_HOLD.tray.icon} strokeWidth={2.2} color={c} />, onPress: later.onOwn ?? later.onPress });
  const pick = lines.find((c) => c.id === 'later');
  if (pick) out.push({ key: 'later', label: 'Later', icon: (c) => <Clock size={GRAPHITE_HOLD.tray.icon - 1} strokeWidth={2.2} color={c} />, onPress: pick.onPress });
  const more = by('more');
  if (more) {
    out.push({ key: 'edit', label: 'Edit', icon: (c) => <Pencil size={GRAPHITE_HOLD.tray.icon - 2} strokeWidth={2.2} color={c} />, onPress: more.onPress });
    out.push({ key: 'who', label: 'Assign', icon: (c) => <User size={GRAPHITE_HOLD.tray.icon - 1} strokeWidth={2.2} color={c} />, onPress: more.onPress });
  }
  return out;
}

type Listener = (spec: HoldTraySpec) => boolean;
let listener: Listener | null = null;

/** Lifts a row into the tray. False when no host is mounted, so the caller can fall back. */
export function openHoldTray(spec: HoldTraySpec): boolean {
  if (!listener) return false;
  return listener(spec);
}

export function HoldTrayHost() {
  const [spec, setSpec] = React.useState<HoldTraySpec | null>(null);
  const [run, setRun] = React.useState(0);
  const openSpec = React.useRef<HoldTraySpec | null>(null);
  React.useEffect(() => {
    listener = (next) => {
      // One tray at a time: a second hold (another finger) is ignored, so no row is left hidden.
      if (openSpec.current) return false;
      openSpec.current = next;
      setSpec(next);
      setRun((n) => n + 1);
      return true;
    };
    return () => {
      listener = null;
    };
  }, []);
  return spec ? (
    <Tray
      key={`tray${run}`}
      spec={spec}
      onDone={() => {
        openSpec.current = null;
        setSpec(null);
      }}
    />
  ) : null;
}

const H = GRAPHITE_HOLD;
const OPEN = springPhysics(H.lift.spring);
const CLOSE_BUTTONS = springPhysics(H.closeButtons);
const CLOSE_LIFT = springPhysics(H.closeLift);
const GLOW_EASE = Easing.bezier(0.19, 1, 0.22, 1);

function Tray({ spec, onDone }: { spec: HoldTraySpec; onDone: () => void }) {
  const still = useStillMotion();
  const win = useWindowDimensions();
  // The face of the card the row sits on, so the copy is that card's colour.
  const face = kitFaceStyle(useThemeMaterial().kit.face);
  const { rect } = spec;
  const lift = useSharedValue(still ? 1 : 0);
  const glow = useSharedValue(still ? 1 : 0);
  const buttons = React.useMemo(() => spec.acts.map(() => ({ v: null as SharedValue<number> | null })), [spec.acts]);
  const openedAt = React.useRef(Date.now());
  const closing = React.useRef(false);
  // Every animated style reads it: the tray mounts and animates at once, and on a slow phone the
  // first frames can run out before the native views are on the screen (redraw-on-screen.ts).
  const drawn = useRedrawOnScreen();

  // Above the row when the tray would reach into the tab bar (mock: r.t + r.h + below + size + 30 > HT - 110).
  const up = rect.y + rect.height + H.tray.below + H.tray.size + H.tray.belowExtra > win.height - H.tray.roomPx;
  const trayHigh = H.tray.size + H.tray.aboveExtra;
  const trayTop = Math.min(Math.max(up ? rect.y - H.tray.below - trayHigh : rect.y + rect.height + H.tray.below, 0), win.height - trayHigh);

  React.useEffect(() => {
    haptics.commit();
    if (still) return;
    lift.value = withSpring(1, OPEN);
    glow.value = withTiming(1, { duration: H.glowMs, easing: GLOW_EASE });
  }, [glow, lift, still]);

  // Ends once, whichever comes first: the spring's end or React's own timer.
  const finished = React.useRef(false);
  const finish = React.useCallback(
    (then?: () => void) => {
      if (finished.current) return;
      finished.current = true;
      onDone();
      spec.onClosed();
      then?.();
    },
    [onDone, spec]
  );
  const close = React.useCallback(
    (then?: () => void) => {
      if (closing.current) return;
      closing.current = true;
      if (still) return finish(then);
      const n = buttons.length;
      buttons.forEach((b, i) => {
        if (b.v) b.v.value = withDelay((n - 1 - i) * H.closeStagger, withSpring(0, CLOSE_BUTTONS));
      });
      glow.value = withTiming(0, { duration: 200 });
      lift.value = withSpring(0, CLOSE_LIFT, (done) => {
        'worklet';
        if (done) runOnJS(finish)(then);
      });
      // The move goes once the row looks settled (the mock's springs are still by then), not at the
      // spring's last tiny step; React also puts the row back if the spring's end never reaches it.
      setTimeout(() => finish(then), H.settleMs);
    },
    [buttons, finish, glow, lift, still]
  );
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  const dimStyle = useAnimatedStyle(() => ({ opacity: (drawn.drawn.value, Math.min(Math.max(lift.value, 0), 1) * H.dim) }));
  const underStyle = useAnimatedStyle(() => ({ opacity: (drawn.drawn.value, Math.min(Math.max(lift.value, 0), 1)) }));
  const copyStyle = useAnimatedStyle(() => {
    const v = (drawn.drawn.value, lift.value);
    return { transform: [{ translateY: v * H.lift.y }, { scale: 1 + (H.lift.scale - 1) * v }] };
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={drawn.onScreen} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, dimStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Put the row back"
          onPress={() => {
            // On touch the press after the finger lifts can land here: the tray must not close as it opens.
            if (Date.now() - openedAt.current > H.tapGuardMs) close();
          }}
        />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[
          {
            position: 'absolute',
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
            borderRadius: H.radius,
          },
          copyStyle,
        ]}
      >
        {/* The raised card's shadow and ring come in with the lift: at rest the copy is the card it lifts from, with no outline. */}
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: H.radius, boxShadow: `${GRAPHITE_SHADOWS.rest}, ${GRAPHITE_SHADOWS.lift}` }, underStyle]} />
        <View style={[StyleSheet.absoluteFill, { borderRadius: H.radius, backgroundColor: GRAPHITE_COLORS.surface }, face]} />
        <View style={[StyleSheet.absoluteFill, { borderRadius: H.radius, overflow: 'hidden' }]}>
          <EdgeLight sectionId={spec.sectionId} level={glow} />
        </View>
        {spec.node}
      </Animated.View>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: trayTop, flexDirection: 'row', justifyContent: 'center', gap: H.tray.gap }}>
        {spec.acts.map((act, i) => (
          <TrayButton
            key={act.key}
            act={act}
            index={i}
            up={up}
            still={still}
            drawn={drawn.drawn}
            onValue={(v) => (buttons[i].v = v)}
            onPress={() => close(act.onPress)}
          />
        ))}
      </View>
    </View>
  );
}

function TrayButton({
  act,
  index,
  up,
  still,
  drawn,
  onValue,
  onPress,
}: {
  act: TrayAct;
  index: number;
  up: boolean;
  still: boolean;
  drawn: SharedValue<number>;
  onValue: (v: SharedValue<number>) => void;
  onPress: () => void;
}) {
  const v = useSharedValue(still ? 1 : 0);
  React.useEffect(() => {
    onValue(v);
    if (still) return;
    v.value = withDelay(index * H.tray.stagger, withSpring(1, OPEN));
    // The values are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => {
    const t = (drawn.value, v.value);
    const from = up ? -H.tray.from.y : H.tray.from.y;
    return {
      opacity: Math.min(Math.max(t * 1.4, 0), 1),
      transform: [{ translateY: (1 - t) * from }, { scale: H.tray.from.scale + (1 - H.tray.from.scale) * t }],
    };
  });
  const ink = act.done ? GRAPHITE_COLORS.done : GRAPHITE_COLORS.text;
  return (
    <Animated.View style={[{ alignItems: 'center', gap: H.tray.labelGap }, style]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={act.label}
        style={{
          width: H.tray.size,
          height: H.tray.size,
          borderRadius: H.tray.size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          experimental_backgroundImage: `linear-gradient(180deg, ${GRAPHITE_COLORS.raised}, ${GRAPHITE_COLORS.surface})`,
          boxShadow: `${GRAPHITE_SHADOWS.rest}, ${H.tray.drop}`,
        }}
      >
        {act.icon(ink)}
      </Pressable>
      <Text importantForAccessibility="no" accessibilityElementsHidden style={{ fontSize: H.tray.label, fontWeight: '600', color: GRAPHITE_COLORS.text2 }}>{act.label}</Text>
    </Animated.View>
  );
}
