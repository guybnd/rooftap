// Money insights on Costs (the money-insights module, Oct 23): a "Worth a
// look" card with the three most pressing, and "See all" opening a sheet
// grouped into Heads up, Save, Reconsider and Going well. Tapping a row in the
// sheet opens its actions: open the cost or category, compare with Scout,
// review the subscriptions (Keep or Cancel each one, with a reminder task to
// cancel; a decided one comes back after the person's ask-again time), or hide
// it. The list comes from core useCostInsights, the same on both apps. Web
// twin: apps/web/src/app/costs/cost-insights.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import {
  ArrowLeftRight,
  CalendarClock,
  CalendarRange,
  ChevronRight,
  Clock,
  Gauge,
  Layers,
  Repeat,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  type IconComponent,
} from '@homeup/ui/src/icons';
import { ArriveView, BottomSheet, LeadingTile, Text, cn, MeterTrack, CardBox, memoRow } from '@homeup/ui';
import {
  useInsightsCard,
  type InsightAction,
  type InsightsReview,
  subscriptionNote,
  type CostInsight,
  INSIGHT_TONE_CLASS,
  type CostInsightsCardProps,
} from '@homeup/core';
import { useOpenRoute } from '@/lib/tab-routes';

const TABULAR = { fontVariant: ['tabular-nums' as const] };
const LABEL = 'text-micro-label uppercase text-muted-foreground';
const CARD = 'overflow-hidden rounded-3xl border border-border/60 bg-card';
const CHIP = 'min-h-9 justify-center rounded-full border border-border px-3';
const ICON: Record<CostInsight['kind'], IconComponent> = {
  short: Wallet,
  missing: Clock,
  differs: ArrowLeftRight,
  price: TrendingUp,
  'price-down': TrendingDown,
  new: Repeat,
  ahead: Gauge,
  subscriptions: Repeat,
  overlap: Layers,
  ending: CalendarClock,
  yearly: CalendarRange,
  under: Sparkles,
  goal: Sparkles,
};

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const CostInsightsCard = memoRow(CostInsightsCardView);

function CostInsightsCardView(props: CostInsightsCardProps) {
  const openRoute = useOpenRoute();
  const card = useInsightsCard(props, openRoute);
  if (!card.count) return null;
  const { sheet, expanded } = card;

  return (
    <ArriveView className={props.bare ? undefined : 'gap-2'}>
      {props.bare ? null : <Text className={cn(LABEL, 'px-1')}>Worth a look</Text>}
      <View className={props.bare ? undefined : CARD}>
        {card.top.map((i, n) => (
          <InsightRow key={i.key} insight={i} divided={n > 0} onPress={() => sheet.show(i.key)} />
        ))}
        {card.hasMore ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => sheet.show(null)}
            className="min-h-12 flex-row items-center justify-between border-t border-border/60 px-4"
          >
            <Text className="text-sm font-medium text-primary">See all {card.count}</Text>
            <ChevronRight size={16} className="text-primary" />
          </Pressable>
        ) : null}
      </View>

      <BottomSheet open={sheet.open} onOpenChange={sheet.setOpen} className="pb-3">
        <View className="gap-1 px-4 pb-2">
          <Text className="font-heading text-title font-semibold text-foreground">Worth a look</Text>
          <Text className="pb-1 text-caption text-muted-foreground">Tap one for what you can do. Hiding one keeps it away until it changes.</Text>
          {card.groups.map((g) => (
              <View key={g.id} className="gap-1 pt-2">
                <Text className={cn(LABEL, 'px-1')}>{g.label}</Text>
                <View className="overflow-hidden rounded-2xl bg-muted/40">
                  {g.insights.map((i, n) => (
                    <View key={i.key} className={cn(n > 0 && 'border-t border-border/60')}>
                      <InsightRow
                        insight={i}
                        divided={false}
                        expanded={expanded === i.key}
                        onPress={() => card.toggle(i.key)}
                      />
                      {expanded === i.key ? (
                        <InsightActions actions={card.actions(i)} review={i.action === 'review' ? card.review : null} onHide={() => card.hide(i)} />
                      ) : null}
                    </View>
                  ))}
                </View>
              </View>
        ))}
        </View>
      </BottomSheet>
    </ArriveView>
  );
}

function InsightRow({ insight: i, divided, expanded, onPress }: { insight: CostInsight; divided: boolean; expanded?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={expanded == null ? undefined : { expanded }}
      onPress={onPress}
      className={cn('min-h-[55px] flex-row items-center gap-3 px-4 py-2.5', divided && 'border-t border-border/60')}
    >
      <LeadingTile sectionId="costs" Icon={ICON[i.kind]} size="sm" />
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-medium text-foreground" numberOfLines={1}>{i.title}</Text>
        <Text className="text-caption text-muted-foreground" numberOfLines={1} style={TABULAR}>{i.detail}</Text>
      </View>
      {i.figure ? (
        <Text className={cn('text-caption font-semibold', INSIGHT_TONE_CLASS[i.figure.tone])} style={TABULAR}>{i.figure.text}</Text>
      ) : null}
    </Pressable>
  );
}

function Chip({ label, onPress, muted, pressed }: { label: string; onPress: () => void; muted?: boolean; pressed?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={pressed == null ? undefined : { selected: pressed }}
      onPress={onPress}
      hitSlop={4}
      className={cn(CHIP, pressed && 'border-transparent bg-muted')}
    >
      <Text className={cn('text-caption font-medium', muted || pressed ? 'text-muted-foreground' : 'text-foreground')}>{label}</Text>
    </Pressable>
  );
}

function InsightActions({ actions, review, onHide }: { actions: InsightAction[]; review: InsightsReview | null; onHide: () => void }) {
  return (
    <View className="gap-2 px-4 pb-3 pl-[56px]">
      {review ? <SubscriptionReview {...review} /> : null}
      <View className="flex-row flex-wrap gap-2">
        {actions.map((a) => (
          <Chip key={a.id} label={a.label} onPress={a.run} />
        ))}
        <Chip label="Hide" muted onPress={onHide} />
      </View>
    </View>
  );
}

/** Keep or Cancel each subscription; the bar counts the ones decided. */
function SubscriptionReview({ subscriptions, decided, decide }: InsightsReview) {
  return (
    <View className="gap-2">
      <MeterTrack
        className="h-1 overflow-hidden rounded-full bg-muted"
        accessibilityRole="progressbar"
        accessibilityLabel="Subscriptions decided"
        accessibilityValue={{ min: 0, max: subscriptions.length, now: decided }}
      >
        <View className="h-full rounded-full bg-success" style={{ width: `${(decided / Math.max(1, subscriptions.length)) * 100}%` }} />
      </MeterTrack>
      <CardBox className="overflow-hidden rounded-xl bg-card">
        {subscriptions.map(({ sub: s, choice }, n) => {
          return (
            <View key={s.key} className={cn('flex-row items-center gap-2 px-3 py-2', n > 0 && 'border-t border-border/60')}>
              <View className="min-w-0 flex-1">
                <Text className="text-sm text-foreground" numberOfLines={1}>{s.name}</Text>
                <Text className="text-caption text-muted-foreground" style={TABULAR} numberOfLines={1}>{subscriptionNote(s)}</Text>
              </View>
              <View accessibilityRole="radiogroup" accessibilityLabel={`Keep or cancel ${s.name}`} className="flex-row rounded-full border border-border p-0.5">
                {(['keep', 'cancel'] as const).map((c) => (
                  <Pressable
                    key={c}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: choice === c }}
                    onPress={() => decide(s, c)}
                    hitSlop={4}
                    className={cn('min-h-8 justify-center rounded-full px-3', choice === c && 'bg-muted')}
                  >
                    <Text className={cn('text-caption font-medium', choice === c ? 'text-foreground' : 'text-muted-foreground')}>{c === 'keep' ? 'Keep' : 'Cancel'}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}
      </CardBox>
    </View>
  );
}
