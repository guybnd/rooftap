// The weather as one raised pill in the head of Home (Graphite, kit.head
// 'number', mock phone.css .wx): the sky's icon in the costs hue, the
// temperature and a short headline. Tapping it does what the weather does on
// every theme today: it opens the hourly ribbon.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { FadeIn, withSpring, type EntryAnimationsValues, type LayoutAnimation } from 'react-native-reanimated';
import { EnterView } from './enter-view';
import { Text } from './text';
import { GRAPHITE_HEAD, GRAPHITE_WEATHER_FILL, springPhysics } from '@homeup/core';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { useEdgeHue } from './edge-light';

export interface WeatherPillProps {
  /** The sky's icon (a lucide component). */
  Icon: React.ComponentType<{ size?: number; color?: string }>;
  /** Degrees, rounded. */
  temp: number;
  /** "Rain at 6pm". */
  headline: string;
  /** What the sky is, for the screen reader ("Partly cloudy"). */
  label: string;
  /** Opens or closes the hourly ribbon; leave it out when there is none. */
  onToggle?: () => void;
  open?: boolean;
  /**
   * The pill replaces its waiting place (WeatherPillPlace): it grows from the
   * place's width to its own and the forecast fades in, instead of snapping
   * wider in one frame (HOUP-764). Read once, when the pill mounts.
   */
  grow?: boolean;
}

const FILL_SPRING = springPhysics(GRAPHITE_WEATHER_FILL.spring);

/**
 * The pill grows out of its waiting place as it is first drawn: a layout
 * animation starts when the view is mounted natively, so a slow start cannot
 * run the grow before the pill is on screen. Its right edge stays put (the
 * place and the pill both end at the gear), so the left edge and the width
 * move on one spring, from the place's width to the pill's own laid out
 * width, which is already capped on a narrow screen.
 */
export function weatherPillGrow(values: EntryAnimationsValues): LayoutAnimation {
  'worklet';
  const from = Math.min(GRAPHITE_HEAD.weather.waitWidth, values.targetWidth);
  return {
    initialValues: { originX: values.targetOriginX + values.targetWidth - from, width: from },
    animations: {
      originX: withSpring(values.targetOriginX, FILL_SPRING),
      width: withSpring(values.targetWidth, FILL_SPRING),
    },
  };
}

const FORECAST_IN = FadeIn.delay(GRAPHITE_WEATHER_FILL.fadeDelayMs).duration(GRAPHITE_WEATHER_FILL.fadeMs);

/**
 * The pill's place while the weather loads: the same raised pill, empty. Home
 * draws it from the start, so the pill is part of the page as it arrives
 * (Graphite's rise) and the weather fills it in, instead of the whole pill
 * popping in seconds later (HOUP-764).
 */
export function WeatherPillPlace() {
  const material = useThemeMaterial();
  const W = GRAPHITE_HEAD.weather;
  return (
    <View
      className="shrink rounded-full bg-card"
      style={{ height: W.height, width: W.waitWidth, boxShadow: material.cardShadow }}
      accessible
      accessibilityLabel="Loading the weather"
    />
  );
}

export function WeatherPill({ Icon, temp, headline, label, onToggle, open, grow }: WeatherPillProps) {
  const material = useThemeMaterial();
  const still = useStillMotion();
  const sun = useEdgeHue('costs');
  const W = GRAPHITE_HEAD.weather;
  // Read once: only the pill that replaces its waiting place grows.
  const [growing] = React.useState(() => !!grow && !still);
  const body = (
    <>
      <Icon size={W.icon} color={sun} />
      <Text className="font-semibold text-foreground" style={{ fontSize: W.temp, fontVariant: ['tabular-nums'] }}>
        {temp}°
      </Text>
      <Text numberOfLines={1} className="shrink font-medium text-muted-foreground" style={{ fontSize: W.headline }}>
        {headline}
      </Text>
    </>
  );
  const row = { height: W.height, paddingLeft: W.padLeft, paddingRight: W.padRight, gap: W.gap };
  const a11y = `${temp} degrees, ${label}. ${headline}`;
  const inner = onToggle ? (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: !!open }}
      accessibilityLabel={a11y}
      accessibilityHint={open ? 'Hides the hourly forecast' : 'Shows the hourly forecast'}
      className="min-w-0 flex-row items-center"
      style={row}
    >
      {body}
    </Pressable>
  ) : (
    <View className="min-w-0 flex-row items-center" style={row} accessible accessibilityLabel={a11y}>
      {body}
    </View>
  );
  return (
    <EnterView
      className="shrink flex-row overflow-hidden rounded-full bg-card"
      style={{ height: W.height, boxShadow: material.cardShadow }}
      entering={growing ? weatherPillGrow : undefined}
    >
      <EnterView className="min-w-0 shrink flex-row" entering={growing ? FORECAST_IN : undefined}>
        {inner}
      </EnterView>
    </EnterView>
  );
}
