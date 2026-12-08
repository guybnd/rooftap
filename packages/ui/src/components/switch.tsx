// HOUP-327: universal Switch primitive, promoted from the summary-hero
// customize sheet's page-local `HeroModuleToggle`. Every phone screen with an
// on/off row imports this one.
//
// HOUP-695: the Pop look Guy picked (look C "big knob with a mark", on colour
// A "the screen accent"). The theme kit picks the look (core switch-look.ts):
// Pop and Vapor draw a thin outlined track with a big sticker knob that shows
// a tick or a dash, slides on Punchy and sinks onto its drop while pressed;
// Graphite draws the same shape soft and scales on press; the Hearth themes
// keep the small switch. Every number comes from core, so web draws the same.
import * as React from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { POP_PRESS, POP_SPRING, SWITCH_KNOB, springPhysics, switchLook, switchSink, type SwitchDrop, type SwitchLook } from '@homeup/core';
import { cn } from '../lib/cn';
import { select } from '../lib/haptics';
import { usePopPress } from '../primitives/pop-press';
import { usePopPage } from '../theme/sketch';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

/** Flipping fires select() itself (Hearth §9), so callers never add their own pulse. */
export function Switch(props: SwitchProps) {
  const material = useThemeMaterial();
  const page = usePopPage();
  const night = material.scheme === 'dark';
  const look = React.useMemo(() => switchLook(material.kit, night, page.accent), [material.kit, night, page.accent]);
  return look ? <KnobSwitch {...props} look={look} sinkPx={switchSink(look, night)} /> : <PlainSwitch {...props} />;
}

function PlainSwitch({ checked, onChange, label, disabled, className }: SwitchProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        select();
        onChange(!checked);
      }}
      className={cn('h-5 w-9 shrink-0 justify-center rounded-full', checked ? 'bg-primary' : 'bg-muted-foreground/30', disabled && 'opacity-50', className)}
    >
      <View className={cn('h-4 w-4 rounded-full bg-white shadow', checked ? 'ml-[18px]' : 'ml-0.5')} />
    </Pressable>
  );
}

const { track: T, knob: K, margin: M, glyph: G } = SWITCH_KNOB;
const SLIDE = springPhysics(POP_SPRING);
const SWITCH_BOX = SWITCH_KNOB.box;
const TRACK_TOP = (SWITCH_BOX.height - T.height) / 2;
/** The knob sits relative to the inside of the track's outline, as in the mock's CSS. */
const KNOB_LEFT = M + T.border + K.left;
const KNOB_TOP = TRACK_TOP + T.border + K.top;
const ROUND = { borderRadius: 999 } as const;
type AnimatedViewStyle = React.ComponentProps<typeof Animated.View>['style'];

function KnobSwitch({ checked, onChange, label, disabled, className, look, sinkPx }: SwitchProps & { look: SwitchLook; sinkPx: number }) {
  const still = useStillMotion();
  const press = usePopPress();
  const on = useSharedValue(checked ? 1 : 0);
  const slide = useSharedValue(checked ? 1 : 0);
  React.useEffect(() => {
    const to = checked ? 1 : 0;
    on.value = still ? to : withTiming(to, { duration: SWITCH_KNOB.fillMs });
    slide.value = still ? to : withSpring(to, SLIDE);
  }, [checked, still, on, slide]);

  const { off: a, on: b } = look;
  // Hard drops are solid shapes behind the part, so nothing animates a shadow (Android blurs an animated one).
  const trackDrop = hardDrop(a.trackDrop);
  const knobDrop = hardDrop(a.knobDrop);

  const face = useAnimatedStyle(() => {
    const p = press.sink.value;
    return look.press === 'sink'
      ? { transform: [{ translateX: sinkPx * p }, { translateY: sinkPx * p }] }
      : { transform: [{ scale: 1 - (1 - SWITCH_KNOB.pressScale) * Math.max(p, 0) }] };
  }, [look.press, sinkPx]);
  const dropOff = trackDrop ? trackDrop.color : 'transparent';
  const dropOn = hardDrop(b.trackDrop)?.color ?? dropOff;
  const dropFill = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [dropOff, dropOn]) }), [dropOff, dropOn]);
  const trackFill = useAnimatedStyle(
    () => ({
      backgroundColor: interpolateColor(on.value, [0, 1], [a.track, b.track]),
      borderColor: interpolateColor(on.value, [0, 1], [a.outline, b.outline]),
    }),
    [a.track, b.track, a.outline, b.outline]
  );
  const knobMove = useAnimatedStyle(() => ({ transform: [{ translateX: K.travel * slide.value }] }));
  const tick = useAnimatedStyle(() => ({ opacity: on.value }));
  const dash = useAnimatedStyle(() => ({ opacity: 1 - on.value }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      unstable_pressDelay={POP_PRESS.restMs}
      onPressIn={press.pressIn}
      onPressOut={press.pressOut}
      onTouchCancel={(_e: GestureResponderEvent) => press.letGo()}
      onPress={() => {
        select();
        onChange(!checked);
      }}
      className={cn('shrink-0', disabled && 'opacity-50', className)}
      style={{ width: SWITCH_BOX.width, height: SWITCH_BOX.height, overflow: 'visible' }}
    >
      {trackDrop ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', left: M + trackDrop.x, top: TRACK_TOP + trackDrop.y, width: T.width, height: T.height }, ROUND, dropFill]}
        />
      ) : null}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }, face]}>
        <Animated.View
          style={[
            { position: 'absolute', left: M, top: TRACK_TOP, width: T.width, height: T.height, borderWidth: T.border },
            ROUND,
            'soft' in a.trackDrop ? { boxShadow: a.trackDrop.soft } : null,
            trackFill,
          ]}
        />
        <Animated.View style={[{ position: 'absolute', left: KNOB_LEFT, top: KNOB_TOP, width: K.size, height: K.size }, knobMove]}>
          {knobDrop ? (
            <View style={[{ position: 'absolute', left: knobDrop.x, top: knobDrop.y, width: K.size, height: K.size, backgroundColor: knobDrop.color }, ROUND]} />
          ) : null}
          <View
            style={[
              { width: K.size, height: K.size, borderWidth: K.border, borderColor: a.knobOutline, backgroundColor: a.knob, alignItems: 'center', justifyContent: 'center' },
              ROUND,
              'soft' in a.knobDrop ? { boxShadow: a.knobDrop.soft } : null,
            ]}
          >
            <Glyph d={G.on} color={a.glyph} style={tick} />
            <Glyph d={G.off} color={a.glyph} style={dash} />
          </View>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

function Glyph({ d, color, style }: { d: string; color: string; style: AnimatedViewStyle }) {
  return (
    <Animated.View style={[{ position: 'absolute', width: G.size, height: G.size }, style]}>
      <Svg width={G.size} height={G.size} viewBox={`0 0 ${G.viewBox} ${G.viewBox}`} fill="none">
        <Path d={d} stroke={color} strokeWidth={G.stroke} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}

/** A hard drop as its offset and colour, or null for a soft one. */
function hardDrop(drop: SwitchDrop): { x: number; y: number; color: string } | null {
  return 'offset' in drop ? { x: drop.offset[0], y: drop.offset[1], color: drop.color } : null;
}
