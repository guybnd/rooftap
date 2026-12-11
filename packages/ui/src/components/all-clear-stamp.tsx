// Pop: All clear. Everything on today is done, and instead of a screen of
// its own Home stays where it is and one big sticker is stamped across it
// (Guy's pick "clear", 2026-12-07). This is the mock's own move: the stamp
// slams on, ink flies off its edge, the page takes the blow (`onHit`, with
// the stamp's centre, so the host can jolt the page and hop its stickers),
// and a streak sticker springs on after it. A tap peels the stamp off; so
// does Back, and so does the stamp itself a little later (POP_ALL_CLEAR.stayMs).
//
// Other themes keep the Moment screen (moment.tsx). The numbers are in core
// POP_ALL_CLEAR, the colours in POP/VAPOR.
import * as React from 'react';
import { AccessibilityInfo, BackHandler, Pressable, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, runOnJS, runOnUI, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Flame } from 'lucide-react-native';
import { POP_ALL_CLEAR, POP_DROPS, POP_INK, VAPOR, springAt } from '@homeup/core';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { POP_FACE } from '../theme/sketch';
import { InkDust } from './ink-dust';
import { celebrate as celebrateHaptic, commit as commitHaptic } from '../lib/haptics';
import { stickerStyle } from '../lib/sticker-style';

/** How long the clock runs: the slam, then the streak's spring, with room to settle. */
const PLAY_MS = POP_ALL_CLEAR.waitMs + POP_ALL_CLEAR.slamMs + POP_ALL_CLEAR.streakAfterMs + 1600;
// The mock's curves: EASE.out, EASE.in, and the two quads of its slam.
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IN = Easing.bezier(0.4, 0, 1, 1);
/** The stamp's own size and corners, as the mock draws it. */
const STAMP = { width: 292, height: 100, radius: 18, line: 3.5, top: 312 } as const;
const DROP = POP_DROPS.xxl;
/** A frame that comes this soon after the last one is a calm frame. */
const CALM_FRAME_MS = 60;
const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const;

export interface AllClearStampProps {
  open: boolean;
  onDismiss: () => void;
  /** The all-clear streak, when there is one to show. */
  streak?: string;
  /**
   * The stamp will hit the page `inMs` from now: where its centre is, in the window. Told ahead
   * of the hit, so the host can set the page's jolt and hops on the UI clock; told at the hit, a
   * busy phone ran them 0.4 to 1.2 s late.
   */
  onHit?: (cx: number, cy: number, inMs: () => number) => void;
  /**
   * Opened this long ahead of its slam (the last big card is still leaving). The stamp is drawn
   * at once, unseen, and the slam waits on the UI clock: opened only after a JS timer, a busy
   * phone slammed it 2.5 s after the count hit 0 where the mock takes 1.3 s.
   */
  delayMs?: number;
}

export function AllClearStamp({ open, onDismiss, streak, onHit, delayMs = 0 }: AllClearStampProps) {
  const material = useThemeMaterial();
  const still = useStillMotion();
  const night = material.scheme === 'dark';
  const { width: screenW } = useWindowDimensions();
  const ink = night ? VAPOR.ink : POP_INK;
  const place = React.useRef<View>(null);

  // One clock, in ms since the stamp was set going, drives the slam and the streak. It rests at
  // PLAY_MS, and every style below answers "at rest, in full view" there. That is also their
  // first answer ever, which matters: Reanimated hands a view its style's first answer again on
  // a later redraw of the screen, and a stamp whose first answer was "not there yet" was put
  // back to it and never seen on a phone.
  const clock = useSharedValue(PLAY_MS);
  const lift = useSharedValue(0);
  const fly = useSharedValue(0);
  const streakOut = useSharedValue(0);
  // The stamp is drawn out of sight and shown only once its clock is seen running on the UI thread,
  // so it is never seen at rest ahead of its slam (a frame's wait was not enough on a phone).
  const [shown, setShown] = React.useState(false);
  useAnimatedReaction(
    () => clock.value < PLAY_MS,
    (runs, ran) => {
      if (runs && !ran) runOnJS(setShown)(true);
    }
  );
  // Counted while drawing, so the ink is put on the page with the stamp and flies on the same clock.
  const [run, setRun] = React.useState(0);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setRun(run + 1);
  }
  const going = React.useRef(false);

  const leave = () => {
    if (going.current) return;
    going.current = true;
    if (still) {
      onDismiss();
      return;
    }
    const { streakOutMs, peelLiftMs, peelFlyMs } = POP_ALL_CLEAR;
    streakOut.value = withTiming(1, { duration: streakOutMs, easing: EASE_IN });
    lift.value = withTiming(1, { duration: peelLiftMs, easing: EASE_OUT });
    fly.value = withDelay(peelLiftMs, withTiming(1, { duration: peelFlyMs, easing: EASE_IN }));
    setTimeout(onDismiss, peelLiftMs + peelFlyMs);
  };

  const peelIfSighted = () => {
    AccessibilityInfo.isScreenReaderEnabled()
      .then((reader) => {
        if (!reader) leave();
      })
      .catch(leave);
  };

  const laidOut = React.useRef(false);
  const playing = React.useRef<{ hitAt: number; landAt: number; timers: ReturnType<typeof setTimeout>[]; on?: boolean; slamAt: number } | null>(null);
  // The clock is set going by the UI thread two frames after the stamp was laid out, and the page is
  // told then where and when the hit comes, so its jolt and hops are set on the same clock.
  const started = (wait: number) => {
    const now = playing.current;
    if (!now) return;
    const t0 = Date.now();
    now.timers.push(
      setTimeout(commitHaptic, wait + now.hitAt),
      setTimeout(celebrateHaptic, wait + now.landAt),
      // Then it peels itself off, the same peel as a tap, so Home under it can be read. Not with a screen
      // reader on: its Dismiss button would go away under the reader's focus.
      setTimeout(peelIfSighted, wait + PLAY_MS + POP_ALL_CLEAR.stayMs)
    );
    // How long until the hit, read off the stamp's own clock each time it is asked (the JS thread hears of the start late).
    const left = () => (clock.value > 0 ? Math.max(0, now.hitAt - clock.value) : Math.max(0, wait - (Date.now() - t0)) + now.hitAt);
    place.current?.measureInWindow((x, y, w, h) => onHit?.(x + w / 2, y + h / 2, left));
  };
  const play = () => {
    const now = playing.current;
    if (!now || now.on) return;
    now.on = true;
    // What is left of the wait for the last card to leave, on the UI clock once the frames are calm.
    const owed = Math.max(0, now.slamAt - Date.now());
    runOnUI(() => {
      'worklet';
      // Waits for the phone to draw two calm frames in a row (the stamp's first, slow frame is behind
      // it), then sets the clock going. Never longer than about two seconds.
      let last = 0;
      let calm = 0;
      let n = 0;
      const tick = (ts: number) => {
        calm = last && ts - last < CALM_FRAME_MS ? calm + 1 : 0;
        last = ts;
        n += 1;
        if (calm >= 2 || n > 120) {
          const wait = Math.max(0, owed - n * 16);
          clock.value = withDelay(wait, withTiming(PLAY_MS, { duration: PLAY_MS, easing: Easing.linear }));
          runOnJS(started)(wait);
        } else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })();
  };
  // Once the stamp is on the screen (drawn faintly, so the phone does its slow first frame before the slam).
  React.useEffect(() => {
    if (shown && laidOut.current) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  React.useEffect(() => {
    if (!open) {
      setShown(false);
      laidOut.current = false;
      return;
    }
    const { waitMs, slamMs, streakAfterMs } = POP_ALL_CLEAR;
    going.current = false;
    lift.value = 0;
    fly.value = 0;
    streakOut.value = 0;
    if (still) {
      clock.value = PLAY_MS;
      setShown(true);
      const off = setTimeout(peelIfSighted, POP_ALL_CLEAR.stayMs);
      return () => clearTimeout(off);
    }
    // Held at its start, out of sight, until the stamp has been put on the screen. Its first frame can
    // take a phone a second (a big new sticker to draw): a slam set going at once had played out
    // inside that frame, and the stamp was simply there.
    clock.value = 0;
    playing.current = { hitAt: waitMs + slamMs, landAt: waitMs + slamMs + streakAfterMs, timers: [], slamAt: Date.now() + delayMs };
    return () => {
      playing.current?.timers.forEach(clearTimeout);
      playing.current = null;
    };
    // The stamp plays once a day; it replays only when it opens again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, still]);

  // Back takes the stamp off, like a tap on it.
  React.useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const stampStyle = useAnimatedStyle(() => {
    const { fromScale, fromTiltDeg, tiltDeg, squashTo, fadeBy, overTo, overAt, peelLiftTiltDeg, peelScale, peelPastPx, peelRisePx, peelFlyTiltDeg } = POP_ALL_CLEAR;
    const { waitMs, slamMs, backMs } = POP_ALL_CLEAR;
    const at = clock.value - waitMs;
    // The way down is t squared, the way back out 1 - (1 - t) squared: the mock's two quads.
    const p = Math.min(1, Math.max(0, at / slamMs));
    const down = p * p;
    const q = Math.min(1, Math.max(0, (at - slamMs) / backMs));
    const back = 1 - (1 - q) * (1 - q);
    const scale =
      at <= slamMs
        ? fromScale + (squashTo - fromScale) * down
        : back < overAt
          ? squashTo + (overTo - squashTo) * (back / overAt)
          : overTo + (1 - overTo) * ((back - overAt) / (1 - overAt));
    const up = lift.value;
    const off = fly.value;
    const tilt = fromTiltDeg + (tiltDeg - fromTiltDeg) * down + (peelLiftTiltDeg - tiltDeg) * up + (peelFlyTiltDeg - peelLiftTiltDeg) * off;
    return {
      // Never quite 0: a phone skips a see-through view, and would do the stamp's slow first drawing in the middle of the slam.
      opacity: Math.max(0.005, Math.min(1, down * fadeBy)),
      transform: [
        { translateX: off * (screenW + peelPastPx) },
        { translateY: -off * peelRisePx },
        { rotate: `${tilt}deg` },
        { scale: scale * (1 + (peelScale - 1) * up) },
      ],
    };
  }, [screenW]);

  // The stamp's drop is its own layer under the face, so it can grow as the stamp lifts.
  const dropStyle = useAnimatedStyle(() => {
    const up = lift.value;
    return { transform: [{ translateX: DROP[0] + POP_ALL_CLEAR.peelDropPx[0] * up }, { translateY: DROP[1] + POP_ALL_CLEAR.peelDropPx[1] * up }] };
  });

  const streakStyle = useAnimatedStyle(() => {
    const { waitMs, slamMs, streakAfterMs, streakFadeMs } = POP_ALL_CLEAR;
    const at = clock.value - (waitMs + slamMs + streakAfterMs);
    const v = clock.value >= PLAY_MS ? 1 : springAt(POP_ALL_CLEAR.streak, at / 1000);
    const [from, to] = POP_ALL_CLEAR.streakTiltDeg;
    return {
      opacity: Math.min(1, Math.max(0, at / streakFadeMs)) * (1 - streakOut.value),
      transform: [{ rotate: `${from + (to - from) * v}deg` }, { scale: POP_ALL_CLEAR.streakFromScale + (1 - POP_ALL_CLEAR.streakFromScale) * v }],
    };
  });

  if (!open || !material.pop) return null;

  const fill = night ? VAPOR.lemon : '#D2F53C';
  const shadow = night ? VAPOR.pink : ink;
  const streakFill = night ? VAPOR.lavender : '#FFE566';
  const streakShadow = night ? VAPOR.mint : ink;

  return (
    // Over the screen, at the mock's own place: 312 px from the top, in the middle across.
    <View
      pointerEvents="box-none"
      style={{ ...FILL, alignItems: 'center', paddingTop: STAMP.top, opacity: shown ? 1 : 0 }}
      onLayout={() => {
        laidOut.current = true;
        if (shown) play();
      }}
    >
      <Pressable
        onPress={leave}
        accessibilityRole="button"
        accessibilityLabel={`All clear. Everything on today is done.${streak ? ` ${streak}.` : ''} Dismiss`}
        style={{ width: STAMP.width, height: STAMP.height }}
      >
        <View ref={place} collapsable={false} pointerEvents="none" style={FILL} />
        <Animated.View style={[FILL, stampStyle]}>
          <Animated.View style={[FILL, { borderRadius: STAMP.radius, backgroundColor: shadow }, dropStyle]} />
          <View
            style={{
              ...FILL,
              alignItems: 'center',
              justifyContent: 'center',
              ...stickerStyle({ fill, ink, line: STAMP.line, drop: 'none', shape: STAMP.radius }, night),
            }}
          >
            <Text style={[POP_FACE, { fontSize: 46, lineHeight: 52, letterSpacing: -1.5, color: ink }]}>All clear</Text>
          </View>
        </Animated.View>
        {/* The ink is there from the start and flies at the hit, on the same clock as the slam. */}
        <InkDust key={run} width={STAMP.width} height={STAMP.height} colour={night ? VAPOR.pink : ink} shape={POP_ALL_CLEAR.dust} clock={clock} atMs={POP_ALL_CLEAR.waitMs + POP_ALL_CLEAR.slamMs} />
        {streak != null && (
          // The mock sets it on the stamp's lower right corner, overlapping it.
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 148,
                top: 90,
                height: 38,
                paddingLeft: 10,
                paddingRight: 13,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                transformOrigin: POP_ALL_CLEAR.streakOrigin,
                ...stickerStyle({ fill: streakFill, ink, drop: 'm', dropColor: streakShadow, shape: 14 }, night),
              },
              streakStyle,
            ]}
          >
            <Flame size={18} color={night ? '#912061' : '#FF5A6E'} strokeWidth={2.6} />
            <Text style={[POP_FACE, { fontSize: 13, lineHeight: 16, color: ink }]}>{streak}</Text>
          </Animated.View>
        )}
      </Pressable>
    </View>
  );
}
