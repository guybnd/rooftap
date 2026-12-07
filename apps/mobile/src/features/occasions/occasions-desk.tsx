// Occasions as a year and a party of people (Guy's pick 2026-12-04, option
// B): headline numbers, the year as a ribbon, and a card per person. The
// maths is core occasions-dashboard.ts. Marks are neutral ink; the next one is
// drawn larger, not in a status hue (Hearth H2).
// Web twin: apps/web/src/app/occasions/occasions-desk.tsx.
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { StatTile, Text, cn, MeterTrack, CardBox, useThemeMaterial, GroupLabel, useSketchSmall } from '@homeup/ui';
import { formatMoney, inDaysLabel, monthShort, type OccasionsKpis, type PersonCard, type RibbonMark } from '@homeup/core';

const MICRO = 'px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground';

function Meter({ value, max }: { value: number; max: number }) {
  const over = value > max;
  return (
    <MeterTrack className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-foreground/10">
      <View className={cn('h-full rounded-full', over ? 'bg-warning' : 'bg-foreground/55')} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </MeterTrack>
  );
}

/** Pop (Guy's pick A, Dec 7): stat tiles filled in soft colours. */
const OCC_FILL = { cherry: '#FFBDC2', sun: '#FCEA7F', mint: '#ABF0D2', sky: '#B5E2FF' } as const;

export function OccasionsKpiGrid({ kpis, nameOf }: { kpis: OccasionsKpis; nameOf: (o: OccasionsKpis['noGift'][number]) => string }) {
  const { soon, thisMonth, spentCents, budgetCents, noGift, openWishes } = kpis;
  return (
    <View className="flex-row flex-wrap gap-2.5">
      {soon > 0 && <StatTile fill={OCC_FILL.cherry} label="Next 60 days" value={String(soon)} caption={`${thisMonth} in the next 30 days`} />}
      {(spentCents > 0 || budgetCents != null) && (
        <StatTile
        fill={OCC_FILL.sun}
        label="Gifts this month"
        value={formatMoney(spentCents)}
        tone={budgetCents != null && spentCents > budgetCents ? 'up' : undefined}
        caption={budgetCents != null ? `of ${formatMoney(budgetCents)} budget` : 'no budget set'}
      >
        {budgetCents ? <Meter value={spentCents} max={budgetCents} /> : null}
      </StatTile>
      )}
      {noGift.length > 0 && <StatTile fill={OCC_FILL.mint} label="Still no gift" value={String(noGift.length)} caption={noGift.slice(0, 3).map(nameOf).join(', ')} />}
      {openWishes > 0 && <StatTile fill={OCC_FILL.sky} label="Wishlist items" value={String(openWishes)} caption="nobody has taken yet" />}
    </View>
  );
}

/** The next 12 months as a line, every occasion on its day. Scrolls sideways on a phone. */
export function OccasionsRibbon({ marks, months, labelOf, onOpen }: { marks: RibbonMark[]; months: number[]; labelOf: (m: RibbonMark) => string; onOpen: (m: RibbonMark) => void }) {
  const width = 560;
  return (
    <View className="gap-1.5">
      <GroupLabel className="mx-1">The year</GroupLabel>
      <CardBox className="overflow-hidden rounded-2xl bg-card">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 30, paddingBottom: 12 }}>
          <View style={{ width }}>
            <View className="h-6 justify-center">
              <View className="h-px bg-border" />
              {marks.map((m) => (
                <Pressable
                  key={m.occasion.id}
                  accessibilityRole="button"
                  accessibilityLabel={labelOf(m)}
                  onPress={() => onOpen(m)}
                  hitSlop={6}
                  className="absolute items-center"
                  style={{ left: m.at * width - 20, width: 40, top: 0, height: 24, justifyContent: 'center' }}
                >
                  <View className={cn('rounded-full bg-foreground', m.next ? 'size-3' : 'size-2 opacity-60')} />
                  {m.named && (
                    <Text numberOfLines={1} className={cn('absolute -top-4 w-24 text-center text-[11px]', m.next ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                      {labelOf(m)}
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
            <View className="mt-1 flex-row">
              {months.map((mo) => (
                <Text key={mo} className="flex-1 text-[11px] text-muted-foreground">
                  {monthShort(mo)}
                </Text>
              ))}
            </View>
          </View>
        </ScrollView>
      </CardBox>
    </View>
  );
}

/** Pop: gift chips are small ink-outlined stickers, readable on any card colour. */
const GIFT_POP = { borderWidth: 2, borderColor: '#1A0B3A', borderRadius: 999, backgroundColor: '#FFFFFF' } as const;
const GIFT_POP_DONE = { ...GIFT_POP, backgroundColor: '#8EF0B4' } as const;
const GIFT_POP_TEXT = { color: '#1A0B3A' } as const;
const GIFT_WORD = { bought: 'bought', booked: 'booked', watching: 'watching', idea: 'idea' } as const;

export function PeopleCards({ people, onOpen }: { people: PersonCard[]; onOpen: (p: PersonCard) => void }) {
  const giftPop = useThemeMaterial().pop;
  // Pop (Guy's pick A, Dec 7): each person card is outlined with a drop, like a sticker.
  const personCard = useSketchSmall(true);
  if (people.length === 0) return null;
  return (
    <View className="gap-1.5">
      <GroupLabel className="mx-1">People</GroupLabel>
      {people.map((p) => (
        <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={p.name} onPress={() => onOpen(p)} className="gap-2 rounded-2xl bg-card px-4 py-3 active:bg-muted/40" style={personCard}>
          <View>
            <Text numberOfLines={1} className="font-heading text-base font-semibold text-foreground">
              {p.name}
            </Text>
            <Text numberOfLines={1} className="text-xs text-muted-foreground">
              {p.occasion.kind === 'holiday' || p.occasion.kind === 'other' ? p.occasion.title : p.occasion.kind === 'birthday' ? 'Birthday' : 'Anniversary'}, {inDaysLabel(p.days)}
            </Text>
          </View>
          {!p.own && (
            <View>
              <View className="flex-row justify-between">
                <Text className="text-xs text-muted-foreground">Budget</Text>
                <Text className="text-xs font-medium text-foreground">{p.budgetCents != null ? `${formatMoney(p.spentCents)} of ${formatMoney(p.budgetCents)}` : 'not set'}</Text>
              </View>
              {p.budgetCents ? <Meter value={p.spentCents} max={p.budgetCents} /> : null}
            </View>
          )}
          {!p.own && (
            <View className="flex-row flex-wrap gap-1">
              {p.gifts.slice(0, 3).map((g, i) => {
                const settled = g.status === 'bought' || g.status === 'booked';
                return (
                  <View key={i} className={cn('max-w-full rounded-md px-1.5 py-0.5', settled ? 'bg-success/15' : 'bg-muted')} style={giftPop ? (settled ? GIFT_POP_DONE : GIFT_POP) : undefined}>
                    <Text numberOfLines={1} className={cn('text-[11px]', settled ? 'font-medium text-success' : 'text-muted-foreground')} style={giftPop ? GIFT_POP_TEXT : undefined}>
                      {g.title}, {GIFT_WORD[g.status]}
                    </Text>
                  </View>
                );
              })}
              {p.gifts.length === 0 && (
                <View className="rounded-md bg-muted px-1.5 py-0.5">
                  <Text className="text-[11px] text-muted-foreground">no ideas yet</Text>
                </View>
              )}
              {p.gifts.length > 3 && <Text className="px-1 text-[11px] text-muted-foreground">+{p.gifts.length - 3}</Text>}
            </View>
          )}
          {p.wishes != null && !p.own && (
            <View className="flex-row justify-between">
              <Text className="text-xs text-muted-foreground">Wishlist</Text>
              <Text className="text-xs font-medium text-foreground">{p.wishes ? `${p.wishes} to pick from` : 'nothing open'}</Text>
            </View>
          )}
        </Pressable>
      ))}
    </View>
  );
}
