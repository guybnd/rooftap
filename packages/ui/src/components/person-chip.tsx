// One person on the head of Home: who is on the hook today and how many
// things they have (or the unassigned count). Every theme draws it here, so a
// screen never draws its own people line. Graphite (kit.head 'number', mock
// phone.css .chip) raises each one as a pill; the other themes keep the plain
// line: an avatar and a name, and the unassigned count as a warning tag.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './text';
import { ArriveView } from './arrive';
import { GRAPHITE_HEAD, POP_SKY_BAND } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';

export interface PersonChipProps {
  /** Draws the person's avatar at the size the theme asks for; leave it out for the unassigned chip. */
  avatar?: (size: number) => React.ReactNode;
  /** "You", a name, or for the unassigned chip the whole text ("1 unassigned"). */
  label: string;
  /** Their count, set after the name in tabular figures. */
  count?: number;
  /** The unassigned nudge: a warning tag on the plain line, a plain pill on Graphite. */
  unassigned?: boolean;
  onPress?: () => void;
  /** The avatar's size on the plain line when a layout asks for its own (the Pop sky band header, core POP_SKY_BAND.avatarPx). */
  avatarPx?: number;
}

const TABULAR = { fontVariant: ['tabular-nums' as const] };

export function PersonChip({ avatar, label, count, unassigned, onPress, avatarPx }: PersonChipProps) {
  const material = useThemeMaterial();
  if (material.kit.head === 'number') {
    const C = GRAPHITE_HEAD.chip;
    const style = { height: C.height, paddingLeft: avatar ? C.padLeft : C.padRight, paddingRight: C.padRight, gap: C.gap, boxShadow: material.cardShadow };
    const body = (
      <>
        {avatar?.(C.avatar)}
        <Text className="font-medium text-muted-foreground" style={{ fontSize: C.text }}>
          {label}
          {count != null && (
            <Text className="font-semibold text-foreground" style={TABULAR}>
              {' '}
              {count}
            </Text>
          )}
        </Text>
      </>
    );
    if (!onPress) return <View className="flex-row items-center rounded-full bg-card" style={style}>{body}</View>;
    return (
      <Pressable onPress={onPress} accessibilityRole="button" className="flex-row items-center rounded-full bg-card" style={style}>
        {body}
      </Pressable>
    );
  }
  if (unassigned) {
    return (
      <View className="rounded-full bg-warning/15 px-2 py-0.5">
        <Text className="text-caption font-medium text-warning" style={TABULAR}>
          {label}
        </Text>
      </View>
    );
  }
  return (
    <View className="flex-row items-center gap-1.5">
      {avatar?.(avatarPx ?? 18)}
      <Text className="text-body font-medium text-foreground">
        {label}
        {count != null && <Text style={TABULAR}>{` ${count}`}</Text>}
      </Text>
    </View>
  );
}

/** The row of people under the head: chips with the theme's gap. */
export function PeopleRow({ children, stacked }: { children: React.ReactNode; /** One person a line (the Pop sky band header, beside the count). */ stacked?: boolean }) {
  const head = useThemeMaterial().kit.head;
  // Grows to the count's height but never below its own lines (flex-1 has a zero basis, so a short count row squashed it).
  if (stacked) return <View className="items-start justify-between" style={{ flexGrow: 1, gap: POP_SKY_BAND.peopleGap, paddingVertical: 2 }}>{children}</View>;
  if (head === 'number') {
    const C = GRAPHITE_HEAD.chip;
    // The row is one part of Graphite's page rise (theme kit page 'rise').
    return (
      <ArriveView only="rise" className="flex-row flex-wrap items-center" style={{ gap: C.rowGap }}>
        {children}
      </ArriveView>
    );
  }
  return <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">{children}</View>;
}
