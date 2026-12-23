// The "To sort" card on Costs (Guy picked it with the quick moves,
// 2026-10-23): this month's new shops, one at a time. The bank's guess is a
// one-tap "Yes", the likely other categories sit under it, and "Other" opens
// the full picker. Saying where a shop goes files it for good (core
// moveCostLine); Skip hides it on this device until the month is over. The
// dots show how many are left. Web twin: apps/web/src/app/costs/to-sort-card.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Text, cn, memoRow } from '@homeup/ui';
import {
  CATEGORY_META,
  useToSortCard,
  type ToSortCardProps,
  TO_SORT_DOT,
} from '@homeup/core';
import { CategoryChip } from './cost-card';

const LABEL = 'text-micro-label uppercase text-muted-foreground';
const CARD = 'overflow-hidden rounded-3xl border border-border/60 bg-card';

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const ToSortCard = memoRow(ToSortCardView);

function ToSortCardView(props: ToSortCardProps) {
  const card = useToSortCard(props);
  if (!card) return null;
  const { name, guess } = card;

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between px-1">
        <Text className={LABEL}>To sort</Text>
        <Text className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {card.count}
        </Text>
      </View>
      <View className={cn(CARD, 'gap-3 p-4')}>
        <View className="flex-row items-center gap-3">
          {guess ? <CategoryChip category={guess} /> : <View className="h-7 w-7 rounded-[9px] border border-dashed border-muted-foreground/60" />}
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-body font-semibold text-foreground">
              {name}
            </Text>
            <Text numberOfLines={1} className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {card.meta}
            </Text>
          </View>
        </View>
        <Text className="text-sm text-muted-foreground">{guess ? `Your bank calls it ${CATEGORY_META[guess].label}. Is that right?` : 'Where does it go?'}</Text>
        {guess ? (
          <Pressable accessibilityRole="button" onPress={() => card.sort(guess)} className="min-h-11 items-center justify-center rounded-2xl bg-primary px-4">
            <Text className="text-sm font-semibold text-primary-foreground">Yes, {CATEGORY_META[guess].label}</Text>
          </Pressable>
        ) : null}
        <View className="flex-row flex-wrap gap-2">
          {card.others.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="button"
              accessibilityLabel={`Move to ${CATEGORY_META[c].label}`}
              onPress={() => card.sort(c)}
              className="min-h-11 flex-row items-center gap-2 rounded-2xl border border-border px-3"
            >
              <CategoryChip category={c} />
              <Text className="text-sm text-foreground">{CATEGORY_META[c].label}</Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Pick a category for ${name}`}
            onPress={card.other}
            className="min-h-11 justify-center rounded-2xl border border-border px-3"
          >
            <Text className="text-sm text-foreground">Other</Text>
          </Pressable>
        </View>
        <View className="flex-row items-center justify-between">
          <View className="flex-row gap-1.5" accessibilityLabel={card.place}>
            {card.dots.map((dot, n) => (
              <View key={n} className={cn('h-1.5 w-1.5 rounded-full', TO_SORT_DOT[dot])} />
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Skip ${name} for now`}
            onPress={card.skip}
            className="min-h-11 justify-center px-2"
          >
            <Text className="text-sm font-medium text-muted-foreground">Skip</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
