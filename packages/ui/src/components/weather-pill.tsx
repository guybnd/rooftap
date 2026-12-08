// The weather as one raised pill in the head of Home (Graphite, kit.head
// 'number', mock phone.css .wx): the sky's icon in the costs hue, the
// temperature and a short headline. Tapping it does what the weather does on
// every theme today: it opens the hourly ribbon.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './text';
import { GRAPHITE_HEAD } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';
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
}

export function WeatherPill({ Icon, temp, headline, label, onToggle, open }: WeatherPillProps) {
  const material = useThemeMaterial();
  const sun = useEdgeHue('costs');
  const W = GRAPHITE_HEAD.weather;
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
  const style = { height: W.height, paddingLeft: W.padLeft, paddingRight: W.padRight, gap: W.gap, boxShadow: material.cardShadow };
  const a11y = `${temp} degrees, ${label}. ${headline}`;
  if (!onToggle) {
    return (
      <View className="shrink flex-row items-center rounded-full bg-card" style={style} accessible accessibilityLabel={a11y}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: !!open }}
      accessibilityLabel={a11y}
      accessibilityHint={open ? 'Hides the hourly forecast' : 'Shows the hourly forecast'}
      className="shrink flex-row items-center rounded-full bg-card"
      style={style}
    >
      {body}
    </Pressable>
  );
}
