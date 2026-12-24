// The Costs glance card (Guy, 2026-10-23): one card under the month with two
// pages, Latest (the last few payments, as on Home's Budget space) and Worth a
// look (the money insights). Swipe between them or tap a tab; nothing moves on
// its own. It opens on Worth a look, with a dot on its tab, while an insight
// is new to this device (core seen-insights.ts). With one page it is a plain
// card under that page's label. A latest payment opens All payments on tap;
// a hold moves it to another category. Rows don't swipe here, so a swipe
// always turns the page. Web twin: apps/web/src/app/costs/costs-glance.tsx.
import * as React from 'react';
import { Pressable, ScrollView, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ViewProps, type ViewStyle } from 'react-native';
import { ArriveView, CardBox, PopOnBlock, PopPressable, SegmentedControl, stickerStyle, usePopBlock, Text, cn, haptics, usePopInk, usePopPage, useThemeMaterial, memoRow } from '@homeup/ui';
import {
  popBlockFill,
  useCostsGlance,
  type CostsGlanceCardProps,
  type CostsGlanceLatest,
  type GlancePage,
  type GlancePayment,
  type RecentBarScale,
  formatMoney,
  recentDayLabel,
  recentVerdictText,
  type SpendingTransaction,
  POP_COST_FILL,
  GLANCE_BARE_CLASS,
  SPEND_VERDICT_CLASS,
} from '@homeup/core';
import { CATEGORY_BAR_FILL, CategoryChip } from './cost-card';
import { CostInsightsCard } from './cost-insights';
import { upBankApi } from './up-bank-api';

const LABEL = 'text-micro-label uppercase text-muted-foreground';
const CARD = 'overflow-hidden rounded-3xl border border-border/60 bg-card';

/** The glance's box: bare on Home's Space, else a card (outlined with a hard drop under Pop). */
function GlanceBox({ bare, ...props }: ViewProps & { bare?: boolean }) {
  return bare ? <View className={GLANCE_BARE_CLASS} {...props} /> : <CardBox className={CARD} {...props} />;
}
const TABULAR = { fontVariant: ['tabular-nums' as const] };

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const CostsGlanceCard = memoRow(CostsGlanceCardView);

/**
 * The glance card with its pages built from the bank overview and the money
 * insights: Costs shows it under the month, Home in its Budget space.
 */
function CostsGlanceCardView(props: CostsGlanceCardProps) {
  const { items, goalCents, current, recentPrefs, insights, bare } = props;
  const glance = useCostsGlance(upBankApi, { items, goalCents, current, recentPrefs, marks: insights?.marks ?? null });

  const pages: GlancePage<React.ReactNode>[] = [];
  if (glance.latest) {
    pages.push({ key: 'latest', label: 'Latest', node: <LatestPage latest={glance.latest} onOpen={props.onOpenPayments} onMove={props.onMovePayment} onSettings={props.onSettings ?? null} /> });
  }
  if (insights && glance.insights) {
    pages.push({
      key: 'insights',
      label: 'Worth a look',
      dot: glance.insights.unseen,
      node: <CostInsightsCard bare items={items} goalCents={goalCents} onOpenItem={props.onOpenItem} onOpenCategory={props.onOpenCategory} {...insights} />,
    });
  }
  if (!pages.length) return null;
  return <CostsGlance key={pages.map((p) => p.key).join('|')} pages={pages} initial={Math.max(0, pages.findIndex((p) => p.dot))} bare={bare} onPage={glance.onPage} />;
}

export function CostsGlance({ pages, initial, onPage, bare }: { pages: GlancePage<React.ReactNode>[]; initial: number; onPage?: (key: string) => void; bare?: boolean }) {
  const [width, setWidth] = React.useState(0);
  const [page, setPage] = React.useState(() => Math.max(0, Math.min(initial, pages.length - 1)));
  const tabsPop = useThemeMaterial().pop;
  const [pageHeights, setPageHeights] = React.useState<Record<string, number>>({});
  const { look: dotsLook } = usePopPage();
  const dotsOnBlock = usePopBlock() !== null;
  // Pop: ink dots (white on a night panel), the current one long.
  const dotsPop = tabsPop ? (dotsOnBlock ? dotsLook.ink : dotsLook.text) : null;
  const scroller = React.useRef<ScrollView>(null);
  const at = Math.min(page, pages.length - 1);
  const shown = pages[at];

  if (!pages.length) return null;
  if (pages.length === 1) {
    return (
      // Label and card are one block, so the label moves with its card in the page's arrive (HOUP-783).
      <ArriveView className="gap-2">
        <Text className={cn(LABEL, bare ? 'px-4' : 'px-1')}>{pages[0].label}</Text>
        <GlanceBox bare={bare}>{pages[0].node}</GlanceBox>
      </ArriveView>
    );
  }

  const turnTo = (n: number) => {
    if (n === at) return;
    haptics.select();
    setPage(n);
    onPage?.(pages[n].key);
  };
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w === width) return;
    if (!width) onPage?.(shown.key);
    setWidth(w);
  };
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    turnTo(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  return (
    <ArriveView className="gap-2">
      {/* Pop: the page tabs are the joined pick-one switch, so they read as
          something to press, with the picked one clear (Guy, Dec 5). */}
      {tabsPop ? (
        <View className={bare ? 'px-4' : 'px-1'}>
          <SegmentedControl
            accessibilityLabel="Money view"
            fitContent
            options={pages.map((p) => ({ value: p.key, label: p.dot && p.key !== shown.key ? `${p.label} •` : p.label, ariaLabel: p.dot ? `${p.label}, new` : undefined }))}
            value={shown.key}
            onChange={(key) => {
              const n = pages.findIndex((p) => p.key === key);
              turnTo(n);
              scroller.current?.scrollTo({ x: n * width, animated: true });
            }}
          />
        </View>
      ) : (
      <View className={cn('flex-row gap-4', bare ? 'px-4' : 'px-1')} accessibilityRole="tablist">
        {pages.map((p, n) => (
          <Pressable
            key={p.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: n === at }}
            accessibilityLabel={p.dot ? `${p.label}, new` : p.label}
            onPress={() => {
              turnTo(n);
              scroller.current?.scrollTo({ x: n * width, animated: true });
            }}
            hitSlop={8}
            className="flex-row items-center gap-1.5"
          >
            <Text className={cn(LABEL, n === at && 'text-foreground')}>{p.label}</Text>
            {p.dot && n !== at ? <View className="h-1.5 w-1.5 rounded-full bg-primary" /> : null}
          </Pressable>
        ))}
      </View>
      )}
      <GlanceBox bare={bare} onLayout={onLayout}>
        {width ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            ref={scroller}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: at * width, y: 0 }}
            onMomentumScrollEnd={onScrollEnd}
            // The box takes the shown page's height, not the tallest page's
            // (a short page left a big empty area under it; emulator audit, Dec 5).
            style={pageHeights[shown.key] ? { height: pageHeights[shown.key] } : undefined}
          >
            {pages.map((p) => (
              <View
                key={p.key}
                style={{ width, alignSelf: 'flex-start' }}
                onLayout={(e) => {
                  const h = Math.round(e.nativeEvent.layout.height);
                  setPageHeights((prev) => (prev[p.key] === h ? prev : { ...prev, [p.key]: h }));
                }}
              >
                {p.node}
              </View>
            ))}
          </ScrollView>
        ) : null}
      </GlanceBox>
      <View className="flex-row justify-center gap-1.5" importantForAccessibility="no-hide-descendants">
        {pages.map((p, n) =>
          dotsPop ? (
            <View key={p.key} style={{ height: 8, width: n === at ? 20 : 8, borderRadius: 4, borderWidth: 2, borderColor: dotsPop, backgroundColor: n === at ? dotsPop : 'transparent' }} />
          ) : (
            <View key={p.key} className={cn('h-1.5 w-1.5 rounded-full', n === at ? 'bg-foreground' : 'bg-muted')} />
          )
        )}
      </View>
    </ArriveView>
  );
}

/** The last few payments, as rows. */
function LatestRows({ payments, onOpen, onMove }: { payments: readonly GlancePayment[]; onOpen: () => void; onMove?: ((t: SpendingTransaction) => void) | null }) {
  return (
    <View>
      {payments.map(({ payment: t, category, meta, amount }, n) => {
        return (
          <Pressable
            key={t.id}
            accessibilityRole="button"
            accessibilityHint={onMove ? 'Hold to move it to another category' : undefined}
            onPress={onOpen}
            onLongPress={onMove && t.amountCents < 0 ? () => onMove(t) : undefined}
            className={cn('min-h-[52px] flex-row items-center gap-3 px-4 py-2', n > 0 && 'border-t border-border/60')}
          >
            {category ? <CategoryChip category={category} /> : <View className="h-7 w-7 rounded-[9px] border border-dashed border-muted-foreground/60" />}
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-sm font-medium text-foreground">
                {t.description}
              </Text>
              <Text numberOfLines={1} className="text-xs text-muted-foreground">
                {meta}
              </Text>
            </View>
            <Text className={cn('text-sm', t.amountCents > 0 ? 'text-success' : 'text-foreground')} style={TABULAR}>
              {amount}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Pop (Guy, Dec 5: "really unclear what is pressable"): each window is a
 * sticker you can press, the open one in the picked colour and pressed in.
 */
function windowSticker(on: boolean, page: ReturnType<typeof usePopPage>, ink: string): ViewStyle {
  // The open window sits pressed in; the others sink on press (PopPressable, Hearth 8.2).
  const down = on;
  return {
    ...stickerStyle(
      {
        fill: on ? page.tints.picked : page.tints.buttonFill,
        line: 2,
        ink,
        // Picked = pressed all the way in: no drop, moved onto where it was.
        drop: down ? 'none' : 'm',
        tone: 'glow',
        shape: 14,
      },
      page.look
    ),
    paddingHorizontal: 10,
    transform: down ? [{ translateX: 3 }, { translateY: 4 }] : [],
  };
}

/**
 * The Latest page with recent spending on top (Guy, 2026-10-24): a box per
 * window (today, 3 days, 7 days by default), each against a usual stretch.
 * Tapping a box opens it: the last two weeks as bars with the window lit,
 * and that stretch's payments in a list that scrolls. Tapping it again goes
 * back to the last few payments. Web twin: costs-glance.tsx RecentStrip.
 */
function LatestPage({
  latest,
  onOpen,
  onMove,
  onSettings,
}: {
  latest: CostsGlanceLatest;
  onOpen: () => void;
  onMove?: ((t: SpendingTransaction) => void) | null;
  onSettings: (() => void) | null;
}) {
  const { windows, open, toggle, day, pickDay, detail } = latest;
  const { pop } = useThemeMaterial();
  const page = usePopPage();
  const ink = usePopInk();
  return (
    <View>
      {windows.length ? (
        <View className="flex-row border-b border-border/60" accessibilityRole="tablist" style={pop ? { borderBottomWidth: 2, borderColor: ink, columnGap: 8, padding: 10 } : undefined}>
          {windows.map((w, n) => {
            const verdict = recentVerdictText(w);
            const on = open === w.days;
            // The open window sits pressed in and has nothing to sink: a plain Pressable keeps its offset (Pop only; off Pop both are the same Pressable, so nothing remounts).
            const Window = on && pop ? Pressable : PopPressable;
            return (
              <Window
                key={w.days}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${w.label}, ${formatMoney(w.cents)}${verdict ? `, ${verdict}` : ''}`}
                onPress={() => toggle(w.days)}
                className={cn('flex-1 gap-0.5 px-3 py-2.5', !pop && n > 0 && 'border-l border-border/60', !pop && on && 'bg-muted/50')}
                style={pop ? windowSticker(on, page, ink) : undefined}
              >
                <PopOnBlock look={pop && page.look.dark ? page.look : null}>
                <Text className={cn(LABEL, on && 'text-foreground')}>{w.label}</Text>
                <Text className="text-lg font-semibold text-foreground" style={TABULAR}>
                  {formatMoney(w.cents)}
                </Text>
                {verdict ? (
                  <Text numberOfLines={2} className={cn('text-[11px]', pop ? 'font-semibold text-foreground' : SPEND_VERDICT_CLASS[w.verdict!])} style={TABULAR}>
                    {verdict}
                  </Text>
                ) : null}
                </PopOnBlock>
              </Window>
            );
          })}
        </View>
      ) : null}
      {latest.billsNote ? (
        <Text className="border-b border-border/60 px-4 py-2 text-xs text-muted-foreground" style={TABULAR}>
          {latest.billsNote}
        </Text>
      ) : null}
      {detail ? (
        <View>
          <RecentBars chart={detail.chart} picked={day} onPick={pickDay} />
          {detail.rows ? (
            detail.rows.length ? (
              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 312 }} nestedScrollEnabled className="border-t border-border/60">
                <LatestRows payments={detail.rows} onOpen={onOpen} onMove={onMove} />
              </ScrollView>
            ) : (
              <Text className="border-t border-border/60 px-4 py-4 text-sm text-muted-foreground">{detail.emptyText}</Text>
            )
          ) : (
            <Text className="border-t border-border/60 px-4 py-4 text-sm text-muted-foreground">{detail.waitText}</Text>
          )}
          <View className="flex-row items-center justify-between border-t border-border/60 px-4 py-2.5">
            <Text className={cn('text-xs', pop ? 'font-semibold text-foreground' : 'text-muted-foreground')} style={TABULAR}>
              {detail.foot}
            </Text>
            {onSettings ? (
              <Pressable accessibilityRole="button" onPress={onSettings} hitSlop={8}>
                <Text className="text-xs font-medium text-primary">Change</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : latest.rows.length ? (
        <LatestRows payments={latest.rows} onOpen={onOpen} onMove={onMove} />
      ) : null}
    </View>
  );
}

const BARS_HEIGHT = 72;

/**
 * A bar per day, split by category like the month chart, the open window's
 * days lit and a dashed line at a usual day. Tapping a bar lists just that
 * day; tapping it again shows the whole window.
 */
function RecentBars({ chart, picked, onPick }: { chart: RecentBarScale; picked: string | null; onPick: (day: string) => void }) {
  const { bars, usualDay, heightOf } = chart;
  const { pop } = useThemeMaterial();
  const ink = usePopInk();
  const { look } = usePopPage();
  // Vapor: bars are bright blocks in the night palette, outlined in ink.
  const barFill = (color: string) => popBlockFill(color, look);
  return (
    <View className="gap-1 px-4 pb-2 pt-3">
      <View style={{ height: BARS_HEIGHT }} className="flex-row items-end gap-[3px]">
        {bars.map((b) => {
          const dim = picked ? b.day !== picked : !b.lit;
          return (
            <Pressable
              key={b.day}
              accessibilityRole="button"
              accessibilityState={{ selected: b.day === picked }}
              accessibilityLabel={`${recentDayLabel(b.day)}, ${formatMoney(b.cents)}`}
              onPress={() => onPick(b.day)}
              className="h-full flex-1 justify-end"
            >
              <View
                className={cn('overflow-hidden rounded-[3px]', dim && (pop ? 'opacity-45' : 'opacity-35'), !b.cents && 'bg-muted')}
                style={[{ height: Math.max(2, heightOf(b.cents, BARS_HEIGHT)) }, pop && b.cents ? { borderWidth: 2, borderColor: ink, borderRadius: 4 } : null]}
              >
                {b.segments
                  .slice()
                  .reverse()
                  .map((seg, k) => (
                    <View
                      key={seg.category ?? 'none'}
                      className={seg.category ? CATEGORY_BAR_FILL[seg.category] : 'bg-muted-foreground/60'}
                      style={[{ flex: seg.cents }, pop ? { backgroundColor: barFill(POP_COST_FILL[seg.category ?? 'rest']), borderTopWidth: k ? 1.5 : 0, borderColor: ink } : null]}
                    />
                  ))}
              </View>
            </Pressable>
          );
        })}
        {usualDay ? (
          <View
            pointerEvents="none"
            className="absolute left-0 right-0 border-t border-dashed border-muted-foreground/70"
            style={{ bottom: heightOf(usualDay, BARS_HEIGHT) }}
          />
        ) : null}
      </View>
      <View className="flex-row justify-between">
        <Text className="text-[10px] text-muted-foreground">{recentDayLabel(bars[0]?.day)}</Text>
        {usualDay ? <Text className="text-[10px] text-muted-foreground">Dashed line: a usual day</Text> : null}
        <Text className="text-[10px] text-muted-foreground">Today</Text>
      </View>
    </View>
  );
}
