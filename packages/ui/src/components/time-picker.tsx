// The one time picker (HOUP-726, epic HOUP-722): Guy's pick A "sticker drums
// with quick chips" from the picker pick page (design/pop-pickers). Every
// number comes from core picker-look.ts, the mock's own values. The web twin
// is apps/web/src/components/time-picker.tsx.
//
// - Quick chips (optional) on top: Pop stickers, the picked one in the band's
//   colour. A tap rolls the drums there.
// - Three drums: hour 1 to 12, minutes in fives, AM/PM. Drag or flick; each
//   number that passes the band gives one tick(). A tap on a number rolls it
//   onto the band.
// - The band sits behind the middle row: the accent sticker (Pop), lemon with
//   a pink drop (Vapor), soft coral (Graphite), the primary (Hearth).
// - No readout under it: the drums show the time.
//
// The value is "HH:MM" 24 h, as before (the old TimeScrollField took the same).
import * as React from 'react';
import { View, type TextStyle } from 'react-native';
import { Text as RNText } from './text';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  PICKER_CHIP,
  PICKER_DRUM,
  POP_SPRING,
  TIME_DRUM_HOURS,
  TIME_DRUM_MINUTES,
  TIME_DRUM_PERIODS,
  drumFlingTarget,
  drumIndexAt,
  drumOffset,
  pickerDropCss,
  pickerLook,
  sameTime,
  springPhysics,
  timeChipLabel,
  timeDrumIndexes,
  type PickerLook,
  usePickerTime,
} from '@homeup/core';
import { cn } from '../lib/cn';
import { useRedrawOnScreen } from '../lib/redraw-on-screen';
import { tick } from '../lib/haptics';
import { useLatestCallback } from '../lib/use-latest-callback';
import { PopPressable } from '../primitives/pop-press';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { usePopPage } from '../theme/sketch';
import { useSheetDismissBlock } from './bottom-sheet';

const { row: ROW, rows: ROWS } = PICKER_DRUM;
const HEIGHT = ROW * ROWS;
const SETTLE = springPhysics(POP_SPRING);

/** The picker's look for the current theme, or null for the Hearth picker. */
export function usePickerLook(): PickerLook | null {
  const material = useThemeMaterial();
  const page = usePopPage();
  const night = material.scheme === 'dark';
  return React.useMemo(() => pickerLook(material.kit, night, page.accent), [material.kit, night, page.accent]);
}

function faceStyle(look: PickerLook | null, size: number): TextStyle {
  if (look?.face === 'pop') return { fontFamily: 'ArchivoBlack_400Regular', fontSize: size };
  return { fontFamily: 'Geist_600SemiBold', fontWeight: '600', fontSize: size };
}

export interface TimePickerProps {
  /** "HH:MM" 24 h (or "HH:MM:SS"); the drums start on 9:00 when it is empty. */
  value: string;
  onChange: (value: string) => void;
  /** Quick chips over the drums, as "HH:MM" ("07:30"). None by default. */
  presets?: readonly string[];
  className?: string;
}

export function TimePicker({ value, onChange, presets, className }: TimePickerProps) {
  const look = usePickerLook();
  // Time state, echo rule and reporting: core use-picker-time.ts (shared with web).
  const { time, move, pick } = usePickerTime(value, onChange);
  const idx = timeDrumIndexes(time);
  const B = PICKER_DRUM.band;
  const bandStyle = look
    ? {
        backgroundColor: look.band,
        borderWidth: look.kind === 'hard' ? B.border : 0,
        borderColor: look.bandOutline,
        boxShadow: pickerDropCss(look.bandDrop),
      }
    : undefined;
  return (
    <View className={className}>
      {presets && presets.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: PICKER_CHIP.gap, marginHorizontal: 2, marginBottom: PICKER_CHIP.below }} accessibilityRole="radiogroup" accessibilityLabel="Quick times">
          {presets.map((p) => (
            <PickerChip
              key={p}
              label={timeChipLabel(p)}
              on={sameTime(p, time)}
              look={look}
              onPress={() => pick(p)}
            />
          ))}
        </View>
      ) : null}
      <View style={{ height: HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: PICKER_DRUM.gap }}>
        <View
          pointerEvents="none"
          className={cn(!look && 'bg-primary')}
          style={[{ position: 'absolute', left: B.inset, right: B.inset, top: ROW, height: ROW, borderRadius: B.radius }, bandStyle]}
        />
        <Drum label="Hour" values={TIME_DRUM_HOURS} index={idx.hour} width={PICKER_DRUM.hourWidth} size={PICKER_DRUM.numberSize} look={look} onIndex={(i) => move('hour', i)} />
        <RNText
          className={cn(!look && 'text-primary-foreground')}
          style={[faceStyle(look, PICKER_DRUM.numberSize), look ? { color: look.bandInk } : null]}
        >
          :
        </RNText>
        <Drum label="Minutes" values={TIME_DRUM_MINUTES} index={idx.minute} width={PICKER_DRUM.minuteWidth} size={PICKER_DRUM.numberSize} look={look} onIndex={(i) => move('minute', i)} />
        <Drum label="AM or PM" values={TIME_DRUM_PERIODS} index={idx.period} width={PICKER_DRUM.periodWidth} size={PICKER_DRUM.periodSize} look={look} onIndex={(i) => move('period', i)} />
      </View>
    </View>
  );
}

/** A quick chip: a Pop sticker that sinks on press; the picked one wears the band. */
export function PickerChip({ label, on, look, onPress, disabled, a11yLabel }: { label: string; on: boolean; look: PickerLook | null; onPress: () => void; disabled?: boolean; a11yLabel?: string }) {
  const C = PICKER_CHIP;
  const style = look
    ? {
        backgroundColor: on ? look.band : look.chip,
        borderWidth: look.kind === 'hard' ? C.border : 0,
        borderColor: on ? look.bandOutline : look.chipOutline,
        boxShadow: pickerDropCss(on ? look.bandDrop : look.chipDrop),
      }
    : undefined;
  return (
    <PopPressable
      accessibilityRole="radio"
      disabled={disabled}
      accessibilityState={{ checked: on, disabled: !!disabled }}
      accessibilityLabel={a11yLabel ?? label}
      immediate
      onPress={() => {
        tick();
        onPress();
      }}
      className={cn('rounded-full', !look && (on ? 'border border-primary bg-primary' : 'border border-border bg-card'))}
      style={[{ paddingVertical: C.padV, paddingHorizontal: C.padH, borderRadius: 999 }, style]}
    >
      <RNText
        className={cn(!look && (on ? 'text-primary-foreground' : 'text-foreground'))}
        style={[{ fontFamily: 'Geist_600SemiBold', fontWeight: '600', fontSize: C.textSize }, look ? { color: on ? look.bandInk : look.ink } : null]}
      >
        {label}
      </RNText>
    </PopPressable>
  );
}

interface DrumProps {
  label: string;
  values: readonly string[];
  index: number;
  width: number;
  size: number;
  look: PickerLook | null;
  onIndex: (index: number) => void;
}

/** One drum: numbers on a column that drags, flicks and snaps to the band. */
export function Drum({ label, values, index, width, size, look, onIndex }: DrumProps) {
  const still = useStillMotion();
  const count = values.length;
  const offset = useSharedValue(drumOffset(index));
  const start = useSharedValue(0);
  const dragging = useSharedValue(false);
  const [centre, setCentre] = React.useState(index);
  const centreRef = React.useRef(index);

  // A new value from outside (a chip, the parent) rolls the drum there.
  React.useEffect(() => {
    if (dragging.value) return;
    const to = drumOffset(index);
    if (Math.abs(offset.value - to) < 0.5) return;
    offset.value = still ? to : withSpring(to, SETTLE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, still]);

  const crossed = React.useCallback((i: number) => {
    if (i === centreRef.current) return;
    centreRef.current = i;
    setCentre(i);
    tick();
  }, []);
  // The caller's onIndex is often a fresh closure: the gestures call the latest one.
  const settle = useLatestCallback(onIndex);

  // One tick per number that passes the band, whether a finger or a spring moves it.
  useAnimatedReaction(
    () => drumIndexAt(offset.value, count),
    (i, prev) => {
      if (prev !== null && i !== prev) runOnJS(crossed)(i);
    }
  );

  // Built once per drum (and again only when its length or motion setting
  // changes), not on every redraw.
  const parts = React.useMemo(() => {
    const roll = (to: number) => {
      'worklet';
      offset.value = still ? drumOffset(to) : withSpring(drumOffset(to), SETTLE);
      runOnJS(settle)(to);
    };
    const pan = Gesture.Pan()
      .activeOffsetY([-4, 4])
      .onStart(() => {
        'worklet';
        dragging.value = true;
        start.value = offset.value;
      })
      .onUpdate((e) => {
        'worklet';
        const min = drumOffset(count - 1);
        let y = start.value + e.translationY;
        // Past either end the column follows at a third of the finger.
        if (y > 0) y = y / 3;
        else if (y < min) y = min + (y - min) / 3;
        offset.value = y;
      })
      .onEnd((e) => {
        'worklet';
        dragging.value = false;
        roll(drumFlingTarget(offset.value, e.velocityY, count));
      })
      .onFinalize(() => {
        'worklet';
        dragging.value = false;
      });
    const tap = Gesture.Tap().onEnd((e) => {
      'worklet';
      // Rows above or below the band roll onto it.
      const rowsFromBand = Math.floor(e.y / ROW) - 1;
      if (rowsFromBand === 0) return;
      const at = drumIndexAt(offset.value, count);
      roll(Math.max(0, Math.min(count - 1, at + rowsFromBand)));
    });
    return { pan, tap };
  }, [count, still, settle, offset, dragging, start]);
  const pan = useSheetDismissBlock(parts.pan);
  const gesture = React.useMemo(() => Gesture.Exclusive(pan, parts.tap), [pan, parts.tap]);

  // A React redraw (another drum's move, a chip) put the column back to its first
  // place on a phone while the drum still knew its own row (HOUP-726 recheck2,
  // run 3). Every drum style reads `drawn`, worked out again after each redraw.
  const { drawn, onScreen } = useRedrawOnScreen();
  React.useEffect(() => {
    onScreen();
  });
  const column = useAnimatedStyle(() => ({ transform: [{ translateY: (drawn.value, ROW + offset.value) }] }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: values[centre] }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const to = Math.max(0, Math.min(count - 1, centre + (e.nativeEvent.actionName === 'increment' ? 1 : -1)));
          offset.value = drumOffset(to);
          onIndex(to);
        }}
        style={{ width, height: HEIGHT, overflow: 'hidden' }}
      >
        <Animated.View style={column}>
          {values.map((v, i) => (
            <DrumItem key={v} text={v} i={i} count={count} centre={i === centre} offset={offset} drawn={drawn} size={size} look={look} />
          ))}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

/** The fade (mocks.css mask): solid between 30% and 70% of the drum, clear at its edges. */
function fadeAt(centreY: number): number {
  'worklet';
  const [a, b] = PICKER_DRUM.fade;
  const top = HEIGHT * a;
  const bottom = HEIGHT * b;
  if (centreY < top) return Math.max(0, centreY / top);
  if (centreY > bottom) return Math.max(0, (HEIGHT - centreY) / (HEIGHT - bottom));
  return 1;
}

function DrumItem({ text, i, count, centre, offset, drawn, size, look }: { text: string; i: number; count: number; centre: boolean; offset: SharedValue<number>; drawn: SharedValue<number>; size: number; look: PickerLook | null }) {
  // Colour and size change on their own timings (mocks.css: color 120ms, transform 160ms),
  // started on the UI thread the moment the number reaches the band. Started from a React
  // effect they ran late on a phone (Pop night recheck 4: pale ink on the band 1 s on).
  const on = useSharedValue(centre ? 1 : 0);
  const grow = useSharedValue(centre ? 1 : 0);
  useAnimatedReaction(
    () => drumIndexAt(offset.value, count) === i,
    (isOn, was) => {
      if (was === null || isOn === was) return;
      on.value = withTiming(isOn ? 1 : 0, { duration: PICKER_DRUM.colourMs });
      grow.value = withTiming(isOn ? 1 : 0, { duration: PICKER_DRUM.scaleMs });
    }
  );
  const ink = look?.ink;
  const bandInk = look?.bandInk;
  const style = useAnimatedStyle(() => {
    const centreY = (drawn.value, ROW + offset.value + i * ROW + ROW / 2);
    return {
      opacity: fadeAt(centreY),
      transform: [{ scale: interpolate(grow.value, [0, 1], [1, PICKER_DRUM.centreScale]) }],
      ...(ink && bandInk ? { color: interpolateColor(on.value, [0, 1], [ink, bandInk]) } : null),
    };
  });
  return (
    <View style={{ height: ROW, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.Text
        className={cn(!look && (centre ? 'text-primary-foreground' : 'text-foreground'))}
        style={[faceStyle(look, size), { fontVariant: ['tabular-nums'], includeFontPadding: false }, style]}
      >
        {text}
      </Animated.Text>
    </View>
  );
}
