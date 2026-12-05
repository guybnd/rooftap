// Rewards as a wallet inventory (Guy's pick 2026-12-04, option A): two
// headline numbers, each card as an item with its stat lines under the face,
// and the best card for each kind of shop. The maths is core
// rewards-dashboard.ts. Web twin: apps/web/src/app/rewards/wallet-desk.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { StatTile, Text, cn, CardBox } from '@homeup/ui';
import { endsInLabel, perkAtStore, type BestForShop, type RewardsKpis, type WalletItemStats } from '@homeup/core';
import { CardFace, MiniFace } from './card-face';

export function RewardsKpiGrid({ kpis }: { kpis: RewardsKpis }) {
  const { livePerks, endingPerks, next } = kpis;
  return (
    <View className="flex-row gap-2.5">
      <StatTile
        label="Live perks"
        value={String(livePerks)}
        caption={endingPerks ? `${endingPerks} ending this month` : livePerks ? 'none ending soon' : 'add one on a card'}
      />
      <StatTile label="Runs out next" value={next ? next.name : 'Nothing soon'} caption={next ? `${next.what}, ${endsInLabel(next.days)}` : 'in the next 30 days'} />
    </View>
  );
}

/** A wallet card as an item: the face you know from the till, then its stats. */
export function WalletItem({
  color,
  title,
  holder,
  detail,
  stats,
  onPress,
  onLongPress,
}: {
  color: string;
  title: string;
  holder: string;
  detail?: string;
  stats: WalletItemStats;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const lines: [string, string][] = [
    ['Best perk', stats.best ? perkAtStore(stats.best.title, stats.best.where) : 'none yet'],
    ['Perks', stats.livePerks ? `${stats.livePerks} live` : 'none'],
    ['Shops', stats.shops.length ? stats.shops.slice(0, 3).join(', ') + (stats.shops.length > 3 ? ` +${stats.shops.length - 3}` : '') : 'no kinds set'],
  ];
  return (
    <CardBox className="overflow-hidden rounded-[20px] bg-card">
      <CardFace color={color} title={title} holder={holder} detail={detail} onPress={onPress} />
      <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityLabel={`${title} details`} className="px-4 pb-3 pt-2 active:bg-muted/40">
        {lines.map(([label, value]) => (
          <View key={label} className="flex-row items-baseline justify-between gap-3 py-0.5">
            <Text className="text-xs text-muted-foreground">{label}</Text>
            <Text numberOfLines={1} className="min-w-0 shrink text-right text-xs font-medium text-foreground">
              {value}
            </Text>
          </View>
        ))}
        {stats.perkEndsInDays != null && (
          <View className="mt-1 self-start rounded-md bg-warning/15 px-1.5">
            <Text className="text-[11px] font-semibold text-warning">a perk {endsInLabel(stats.perkEndsInDays)}</Text>
          </View>
        )}
      </Pressable>
    </CardBox>
  );
}

/** For each kind of shop, the card to use and why; kinds with no card last. */
export function BestCardPanel({ rows, colorOf, onOpen }: { rows: BestForShop[]; colorOf: (row: BestForShop) => string; onOpen: (row: BestForShop) => void }) {
  return (
    <View className="gap-1.5">
      <Text className="px-1 text-micro-label uppercase text-muted-foreground">Best card for each shop</Text>
      <CardBox className="overflow-hidden rounded-2xl bg-card">
        {rows.length === 0 && <Text className="px-4 py-3 text-sm text-muted-foreground">Set a kind of shop on a card&apos;s stores to see this.</Text>}
        {rows.map((r, i) => (
          <Pressable
            key={r.shop}
            accessibilityRole="button"
            onPress={() => onOpen(r)}
            className={cn('flex-row items-center gap-3 px-4 py-2.5 active:bg-muted/40', i > 0 && 'border-t border-border')}
          >
            <Text numberOfLines={1} className="w-24 text-sm text-muted-foreground">
              {r.shop}
            </Text>
            {r.scheme ? (
              <>
                <MiniFace color={colorOf(r)} />
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="text-sm font-medium text-foreground">
                    {r.scheme.name}
                  </Text>
                  <Text numberOfLines={1} className="text-xs text-muted-foreground">
                    {r.perk ? perkAtStore(r.perk.title, r.store) : r.store}
                  </Text>
                </View>
              </>
            ) : (
              <Text className="flex-1 text-sm text-muted-foreground">No card yet</Text>
            )}
          </Pressable>
        ))}
      </CardBox>
    </View>
  );
}
