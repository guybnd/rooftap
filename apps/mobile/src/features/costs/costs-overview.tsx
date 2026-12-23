// Costs, redesigned (Guy's spec, Oct 22): one page for a month. On top, what
// was spent out of the goal and what the month should end at; income and what
// should be left when there is income; a chart of the months (picking one sets
// the whole page to it); then the categories, each opening in place to its
// shops, recurring costs and costs added by hand, with what's still to come.
// Every number comes from core costMonth (cost-month.ts), the same function
// Home, the digest and the assistant read. A row's source is an icon only: a
// bank for a connector, a pen for one added by hand. A row moves to another
// category in two taps (Guy, 2026-10-23): hold it for its menu (core
// costRowMenu, "Move to" on top), or swipe right for the likely categories
// first. Swipe left hides a shop's payments for the month, or archives a cost.
// Web twin: apps/web/src/app/costs/costs-overview.tsx.
import * as React from 'react';
import { Pressable, View, type ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Archive,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  EyeOff,
  FileText,
  Landmark,
  LayoutDashboard,
  MessageSquare,
  MoreHorizontal,
  PenLine,
  Plus,
  Repeat,
  Settings,
  Sparkles,
  Wallet,
  List,
  type IconComponent,
} from '@homeup/ui/src/icons';
import { AddButton, ArriveView, BottomSheet, CardBox, CommentLine, ListGroup, SheetLinkRow, Cheer, CheerGlow, MeterTrack, OfflineNote, SwipeActions, Text, cn, PopHeroMark, usePopInk, usePopMeter, useThemeMaterial, usePopRowRule, PageHead, HeadText, HeadView, usePageHeadFolded } from '@homeup/ui';

// Pop: the month bar is the thick one (the mock's Costs bar).
const POP_COST_BAR = { height: 20 } as const;
// Pop: a cost line wears its own picture, so it steps in less far.
const POP_LINE = { paddingLeft: 30 } as const;
import {
  RowCommentsProvider,
  useRowCommentLine,
  bankDayLabel,
  costCategoryLabel,
  formatMoney,
  useCostsBoard,
  type CostBoardCategory,
  type CostBoardLine,
  type CostsPage,
  useShopPayments,
  costCategoryKey,
  lineMeta,
  lineMetaTone,
  LINE_META_CLASS,
  monthLongName,
  monthChart,
  monthMeterShare,
  costLineRepeats,
  monthShortName,
  goalStatus,
  moneyFlow,
  signedMoney,
  type CostCategory,
  type CostItem,
  type CostMonth,
  type CostMonthLine,
  costLineAmountLabel,
  costLineIsGhost,
  spendBarParts,
  POP_COST_FILL,
  COST_SCOPE_OPTIONS,
  COST_LINE_SHADES,
  categoryAmounts,
  categoryMeta,
} from '@homeup/core';
import { CategoryPickerSheet } from './category-picker';
import { ArchivedCosts } from './archived-costs';
import { CostRowSheet } from './cost-row-sheet';
import { CATEGORY_BAR_FILL, CategoryChip } from './cost-card';
import { TransactionSheet } from './money-view';
import { upBankApi } from './up-bank-api';
import { CostsGlanceCard } from './costs-glance';
import { GoalStatusLines } from './goal-status';
import { ChangeChip, CostKpiGrid } from './cost-desk';
import { PageScroll } from '@/components/page-scroll';
import { PanelsSheet } from '@/components/panels-sheet';
import { ToSortCard } from './to-sort-card';
import { useOpenRoute } from '@/lib/tab-routes';
import { HelperMenuRow } from '@/components/helper-button';
import { FocusTarget } from '@/components/focus-flash';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';

const TABULAR = { fontVariant: ['tabular-nums' as const] };
const LABEL = 'text-micro-label uppercase text-muted-foreground';
const CARD = 'overflow-hidden rounded-3xl border border-border/60 bg-card';
const SOURCE_ICON: Record<string, IconComponent> = { up: Landmark, csv: FileText, manual: PenLine };
/** Months the chart shows: nine back, this one, two ahead. */
const CHART_HEIGHT = 84;

/** The cost line a link opened Costs at (`?focus=<id>`): its row scrolls into view and flashes. */
const FocusLineContext = React.createContext<string | null>(null);

export interface CostsOverviewProps {
  /** The page around this one (core useCostsPage). */
  page: CostsPage;
  /** A link opened Costs at this cost line (`?focus=<id>`, the Assistant's rows). */
  focusId?: string | null;
  /** Costs settings (module-settings.ts): the More menu's last row and the goal on the total open it. Null when there is nothing to set. */
  onOpenSettings: { label: string; open: () => void } | null;
  /** The ⋯ menu: every payment, as a plain list. Null when no payments come in. */
  onOpenPayments: (() => void) | null;
  /** The page's scroller, for a link that opens Costs at one line. */
  scrollRef: React.RefObject<ScrollView | null>;
  /** Rendered between the categories and the end of the page (suggestions). */
  footer?: React.ReactNode;
}

// Before the bank payments land: shapes where the total, chart and
// categories go, so no total shows that leaves the bank out.
function Waiting() {
  return (
    <View className="gap-5" accessibilityLabel="Reading your bank payments">
      <View className="gap-3 px-1">
        <View className="h-3 w-24 rounded bg-muted" />
        <View className="h-10 w-40 rounded-lg bg-muted" />
        <View className="h-2 w-full rounded-full bg-muted" />
      </View>
      <View className="h-40 rounded-2xl bg-muted" />
      <Text className="px-1 text-sm text-muted-foreground">Reading your bank payments</Text>
      <View className="h-56 rounded-2xl bg-muted" />
    </View>
  );
}

export function CostsOverview({ page, focusId, onOpenSettings, onOpenPayments, scrollRef, footer }: CostsOverviewProps) {
  const insets = useSafeAreaInsets();
  const openRoute = useOpenRoute();
  const { items, goalCents, panels } = page;
  const board = useCostsBoard({ page, focusId, api: upBankApi, go: openRoute, onOpenPayments, onOpenSettings });
  const { ready, scope, months, month, name, focus, cheer, choices, more, toSort } = board;

  return (
    <RowCommentsProvider supabase={getCurrentSupabaseClient()} table="cost_item_comments" fkColumn="cost_item_id" entityIds={board.commentIds} handle={board.comments}>
    <FocusLineContext.Provider value={focusId ?? null}>
    <PageScroll
      ref={scrollRef}
      keyboard
      head={
        <PageHead
          title={
            scope ? (
              <HeadView part="fade" accessibilityRole="radiogroup" accessibilityLabel="Whose costs" className="flex-row items-center gap-4">
                {COST_SCOPE_OPTIONS.map((o) => {
                  const on = scope === o.value;
                  return (
                    <Pressable
                      key={o.value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      onPress={() => board.pickScope(o.value)}
                      className={cn('h-9 justify-center border-b-2', on ? 'border-foreground' : 'border-transparent')}
                    >
                      <Text className={cn('text-[15px]', on ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground')}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </HeadView>
            ) : 'Costs'
          }
          actions={
            <>
              <AddButton onPress={() => page.addCost()} accessibilityLabel="Add a cost" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="More"
                onPress={more.show}
                className="h-10 w-10 items-center justify-center rounded-full"
              >
                <MoreHorizontal size={20} className="text-foreground" />
              </Pressable>
            </>
          }
          lede={ready ? <HeroTop month={month} goalCents={goalCents} cheer={cheer} onEditGoal={onOpenSettings?.open ?? null} /> : undefined}
        />
      }
      // The month's bar sits close under its number, as one block.
      headGap={ready ? 8 : 16}
      contentContainerStyle={{ gap: 16, paddingBottom: insets.bottom + 96 }}
    >
      {board.connected && <OfflineNote about="bank" />}
      {!ready ? (
        <Waiting />
      ) : (
        <>
        <HeroMeter month={month} kept={board.keptCategories} goalCents={goalCents} cheer={cheer} focus={focus} onFocus={board.pickFocus} />
        {panels.arranged.filter((p) => p.shown).map((p) => (
          <React.Fragment key={p.id}>
            {p.id === 'kpis' ? (
              month.categories.length > 0 && <CostKpiGrid kpis={board.kpis} current={month.when === 'current'} />
            ) : p.id === 'chart' ? (
              <MonthChart months={months} picked={month.month} goalCents={goalCents} onPick={board.pickMonth} focus={focus} onClearFocus={board.clearFocus} />
            ) : p.id === 'glance' ? (
            <CostsGlanceCard
              items={items}
              goalCents={goalCents}
              current={month.when === 'current'}
              recentPrefs={page.recentPrefs}
              insights={page.insights}
              onOpenPayments={() => onOpenPayments?.()}
              onMovePayment={board.movePayment}
              onSettings={onOpenSettings?.open ?? null}
              onOpenItem={page.openItem}
              onOpenCategory={board.openCategory}
            />
            ) : null}
          </React.Fragment>
        ))}

        {toSort ? <ToSortCard month={month} monthName={name} choices={choices} onSort={toSort.sort} onOther={toSort.other} /> : null}

        {month.categories.length === 0 ? (
          <Text className="px-1 text-sm text-muted-foreground">{board.emptyText}</Text>
        ) : (
          <ArriveView className="gap-2">
            <View className="flex-row justify-between px-1">
              <Text className={LABEL}>Categories</Text>
              <Text className={LABEL}>{month.when === 'past' ? 'Paid' : 'Paid · to come'}</Text>
            </View>
            <CardBox className={CARD}>
              {board.categories.map((row, n) => (
                <CategoryRow key={row.id} row={row} divided={n > 0} monthName={name} when={month.when} />
              ))}
            </CardBox>
          </ArriveView>
        )}

        {board.income ? (
          <View className="gap-2">
            <Text className={cn(LABEL, 'px-1')}>Money in · not counted in costs</Text>
            <CardBox className={CARD}>
              <CategoryRow row={board.income} divided={false} monthName={name} when={month.when} income />
            </CardBox>
          </View>
        ) : null}
        </>
      )}

      {footer}
      <ArchivedCosts items={page.archived} onOpen={page.openItem} onBringBack={(item) => page.archive(item, false)} />

      <ShopSheet
        line={board.shopSheet.line}
        month={month.month}
        items={items}
        nameOf={page.nameOf}
        onClose={board.shopSheet.close}
        onOpenItem={page.openItem}
        onSetAmount={page.setAmount}
        onMove={board.shopSheet.move}
      />

      <CostRowSheet state={board.rowSheet.state} choices={choices} onClose={board.rowSheet.close} />
      <CategoryPickerSheet pick={board.pickSheet.pick} choices={choices} onClose={board.pickSheet.close} />

      <PanelsSheet open={board.panelsSheet.open} onOpenChange={board.panelsSheet.setOpen} panels={panels} />
      <BottomSheet open={more.open} onOpenChange={more.setOpen} className="pb-3">
        <View className="gap-1 px-4 pb-2">
          {more.addIncome ? (
            <>
              <Text className={cn(LABEL, 'px-1 pt-1')}>{name}</Text>
              <ListGroup bordered={false} className="overflow-hidden rounded-2xl bg-muted/40">
                <SheetLinkRow Icon={Wallet} label="Add income" hint="Pay or other money in. It never counts as a cost." onPress={more.addIncome} />
              </ListGroup>
            </>
          ) : null}
          <Text className={cn(LABEL, 'px-1', more.addIncome ? 'pt-3' : 'pt-1')}>Look closer</Text>
          <ListGroup bordered={false} className="overflow-hidden rounded-2xl bg-muted/40">
            {more.payments ? <SheetLinkRow Icon={List} label="All payments" hint="Every payment as a list, to search and move." onPress={more.payments} /> : null}
            {more.summarise ? <SheetLinkRow Icon={Sparkles} label={more.summarise.label} onPress={more.summarise.run} /> : null}
            {/* The Money helper lives in More, with its count; its brief loads only while More is open. */}
            {more.helper ? <HelperMenuRow module="costs" onOpen={() => more.setOpen(false)} /> : null}
            <SheetLinkRow Icon={MessageSquare} label="Ask the assistant" onPress={more.ask} />
            <SheetLinkRow Icon={LayoutDashboard} label="Panels" hint="Pick what shows above the categories." onPress={more.panels} />
          </ListGroup>
          {more.settings ? (
            <ListGroup bordered={false} className="mt-3 overflow-hidden rounded-2xl bg-muted/40">
              <SheetLinkRow Icon={Settings} label={more.settings.label} onPress={more.settings.run} />
            </ListGroup>
          ) : null}
        </View>
      </BottomSheet>
    </PageScroll>
    </FocusLineContext.Provider>
    </RowCommentsProvider>
  );
}

/** The page's lede: what the month cost, out of its goal. A press opens the goal. */
function HeroTop({ month, goalCents, cheer, onEditGoal }: { month: CostMonth; goalCents: number | null; cheer: number; onEditGoal: (() => void) | null }) {
  const name = monthLongName(month.month);
  const folded = usePageHeadFolded();
  return (
    // A block of the page, so the hero moves with the page's arrive (HOUP-783).
    <ArriveView className="gap-2" pointerEvents={folded ? 'none' : 'box-none'}>
      <HeadText part="fade" className={cn(LABEL, 'self-start')}>
        {month.when === 'future' ? `Expected in ${name}` : `Spent in ${name}`}
      </HeadText>
      <View className="flex-row items-baseline gap-2" pointerEvents="box-none">
        <Cheer play={cheer} part="num" onPress={onEditGoal ?? undefined}>
          <PopHeroMark>
            <Text className="text-hero-section text-foreground" style={TABULAR}>
              {formatMoney(month.when === 'future' ? month.expectedCents : month.paidCents)}
            </Text>
          </PopHeroMark>
        </Cheer>
        <HeadText part="label" accessibilityRole={onEditGoal ? 'button' : undefined} accessibilityLabel="Change the monthly goal" onPress={onEditGoal ?? undefined} className="text-title text-muted-foreground" style={TABULAR}>
          {goalCents ? `of ${formatMoney(goalCents)}` : 'Set a goal'}
        </HeadText>
      </View>
    </ArriveView>
  );
}

/** Under the lede: the month's bar against the goal, what that means, and money in and left. */
function HeroMeter({
  month,
  kept,
  goalCents,
  cheer,
  focus,
  onFocus,
}: {
  month: CostMonth;
  /** Pop (audit pick charts B): the chart's two named categories; the rest share one white fill. */
  kept: (CostCategory | null)[];
  goalCents: number | null;
  cheer: number;
  focus: string | null;
  onFocus: (key: string) => void;
}) {
  const segments = spendBarParts(month);
  const popMeter = usePopMeter();
  const { look } = useThemeMaterial();
  const popFill = (c: CostCategory | null) => (kept.includes(c) ? POP_COST_FILL[c ?? 'rest'] : look.onBlock);
  const pct = monthMeterShare(month, goalCents);
  const status = goalStatus(month, goalCents);
  const flow = moneyFlow(month);
  return (
    <ArriveView className="gap-2">
      <MeterTrack className="h-3 rounded-full bg-muted" style={popMeter ? POP_COST_BAR : undefined}>
        {month.toComeCents > 0 ? (
          <View className="absolute bottom-0 left-0 top-0 rounded-full border border-dashed border-foreground/50 bg-foreground/10" style={{ width: pct(month.expectedCents) }} />
        ) : null}
        <View className="absolute bottom-0 left-0 top-0 flex-row overflow-hidden rounded-full" style={{ width: pct(month.paidCents) }}>
          {segments.map((c) => {
            const key = costCategoryKey(c.category);
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: focus === key }}
                accessibilityLabel={`${costCategoryLabel(c.category)} ${formatMoney(c.paidCents)}. Show it on the chart`}
                hitSlop={{ top: 12, bottom: 12 }}
                onPress={() => onFocus(key)}
                className={cn('h-full', fillOf(c.category), focus && focus !== key && 'opacity-30')}
                style={[{ width: `${c.percent}%` }, popMeter && { backgroundColor: popFill(c.category), borderRightWidth: 2, borderColor: look.black }]}
              />
            );
          })}
        </View>
        <CheerGlow play={cheer} className="rounded-full" />
        {goalCents ? <View pointerEvents="none" className="absolute -bottom-1 -top-1 w-0.5 rounded bg-foreground" style={{ left: pct(goalCents) }} /> : null}
      </MeterTrack>
      <GoalStatusLines lines={status} />
      {flow ? (
        <View className="flex-row gap-2 pt-1">
          <Stat label={flow.incomeLabel} value={formatMoney(flow.income)} hint={flow.incomeHint} />
          <Stat label={flow.leftLabel} value={signedMoney(flow.left)} hint={flow.leftHint} tone={flow.left < 0 ? 'danger' : 'success'} />
        </View>
      ) : null}
    </ArriveView>
  );
}


function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'success' | 'danger' }) {
  return (
    <View className="flex-1 rounded-2xl bg-muted/40 px-3 py-2">
      <Text className={LABEL}>{label}</Text>
      <Text className={cn('text-body font-semibold', tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-destructive' : 'text-foreground')} style={TABULAR}>
        {value}
      </Text>
      {hint ? <Text className="text-caption text-muted-foreground" style={TABULAR}>{hint}</Text> : null}
    </View>
  );
}

// Memo: a sheet opening on the page (a row's menu, a shop, More) leaves the chart as it is.
const MonthChart = React.memo(function MonthChart({
  months,
  picked,
  goalCents,
  onPick,
  focus,
  onClearFocus,
}: {
  months: CostMonth[];
  picked: string;
  goalCents: number | null;
  onPick: (key: string) => void;
  focus: string | null;
  onClearFocus: () => void;
}) {
  const { pop, look } = useThemeMaterial();
  const ink = usePopInk();
  const { bars, heightOf: h, focusLabel, folded } = React.useMemo(() => monthChart({ months, goalCents, focus, height: CHART_HEIGHT, fold: pop }), [months, goalCents, focus, pop]);
  const pickedBar = bars[months.findIndex((m) => m.month === picked)];
  // Pop (audit pick charts B): at most three colours, named in a legend.
  const foldColour = (k: CostCategory | null | 'rest') => (k === 'rest' ? look.onBlock : POP_COST_FILL[k ?? 'rest']);
  return (
    <ArriveView accessibilityLabel="Costs by month" className="gap-1">
      {focusLabel ? (
        <View className="flex-row items-center justify-between gap-2">
          <Text className="text-caption font-semibold text-foreground" style={TABULAR}>
            {focusLabel} in {monthLongName(picked)}: {formatMoney(pickedBar?.paid ?? 0)}
          </Text>
          <Pressable accessibilityRole="button" onPress={onClearFocus} hitSlop={8} className="rounded-full bg-muted px-2.5 py-0.5">
            <Text className="text-caption text-muted-foreground">Show all</Text>
          </Pressable>
        </View>
      ) : null}
      <View className="flex-row items-end gap-1" style={{ height: CHART_HEIGHT }}>
        {goalCents && !focus ? <View className="absolute left-0 right-0 border-t border-dashed border-muted-foreground/50" style={{ bottom: h(goalCents) }} /> : null}
        {months.map((m, i) => {
          const on = m.month === picked;
          const bar = bars[i];
          return (
            <Pressable
              key={m.month}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${monthLongName(m.month)}, ${formatMoney(bar.paid + bar.toCome)}`}
              onPress={() => onPick(m.month)}
              className={cn('h-full flex-1 justify-end', !on && 'opacity-45')}
            >
              {bar.toCome > 0 ? (
                <View
                  className={cn('rounded-t-[4px] border border-b-0 border-dashed', on ? 'border-foreground/70' : 'border-muted-foreground/60')}
                  style={{ height: Math.max(2, h(bar.toCome)) }}
                />
              ) : null}
              <View
                className={cn('flex-col-reverse overflow-hidden', bar.toCome > 0 ? 'rounded-b-[3px]' : 'rounded-[4px]')}
                style={pop && bar.paid > 0 ? { borderWidth: 2, borderColor: ink, borderRadius: 4 } : undefined}
              >
                {folded
                  ? folded.bars[i].map((seg, j) => (
                      <View
                        key={seg.category ?? 'none'}
                        style={[{ height: Math.max(1, h(seg.cents)), backgroundColor: foldColour(seg.category) }, j > 0 && { borderBottomWidth: 2, borderColor: ink }]}
                      />
                    ))
                  : bar.segments.map((seg) => (
                      <View
                        key={seg.key}
                        className={cn(fillOf(seg.category), focus && COST_LINE_SHADES[seg.shade % COST_LINE_SHADES.length], focus && 'border-t border-background/40')}
                        style={[{ height: Math.max(1, h(seg.cents)) }, pop && { backgroundColor: POP_COST_FILL[seg.category ?? 'rest'] }]}
                      />
                    ))}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row gap-1">
        {months.map((m) => (
          <Text key={m.month} className={cn('flex-1 text-center text-[10px]', m.month === picked ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
            {monthShortName(m.month)}
          </Text>
        ))}
      </View>
      {folded && folded.kept.length > 0 ? (
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1 pt-1" accessibilityLabel="Chart legend">
          {[...folded.kept, 'rest' as const].map((k) => (
            <View key={k ?? 'none'} className="flex-row items-center gap-1.5">
              <View style={{ width: 12, height: 12, borderRadius: 3, borderWidth: 2, borderColor: ink, backgroundColor: foldColour(k) }} />
              <Text className="text-caption text-foreground">{k === 'rest' ? 'Everything else' : costCategoryLabel(k)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </ArriveView>
  );
});

function fillOf(category: CostCategory | null): string {
  return category ? CATEGORY_BAR_FILL[category] : 'bg-muted-foreground/60';
}

function CategoryRow({
  row,
  divided,
  monthName: name,
  when,
  income,
}: {
  row: CostBoardCategory;
  divided: boolean;
  monthName: string;
  when: CostMonth['when'];
  income?: boolean;
}) {
  const { category: c, open: isOpen, trend } = row;
  const rowRule = usePopRowRule();
  const meta = categoryMeta(c, when);
  const { cents, toComeCents } = categoryAmounts(c);
  return (
    <View className={cn(divided && 'border-t border-border/60')} style={divided ? rowRule : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        onPress={row.toggle}
        onLongPress={row.menu}
        className="min-h-14 flex-row items-center gap-3 px-4 py-2"
      >
        {c.category ? <CategoryChip category={c.category} /> : <View className="h-7 w-7 rounded-[9px] border border-dashed border-muted-foreground/60" />}
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-sm font-medium text-foreground">
            {costCategoryLabel(c.category)}
          </Text>
          {meta ? (
            <Text numberOfLines={1} className="text-xs text-muted-foreground" style={TABULAR}>
              {meta}
            </Text>
          ) : null}
        </View>
        {trend?.changePercent != null ? <ChangeChip percent={trend.changePercent} /> : null}
        <View className="items-end">
          <Text className={cn('text-sm font-semibold', income ? 'text-success' : 'text-foreground')} style={TABULAR}>
            {income ? '+' : ''}
            {formatMoney(cents)}
          </Text>
          {toComeCents > 0 ? (
            <Text className="text-xs text-muted-foreground" style={TABULAR}>
              ~{formatMoney(toComeCents)} to come
            </Text>
          ) : null}
        </View>
        {isOpen ? <ChevronDown size={16} className="text-muted-foreground" /> : <ChevronRight size={16} className="text-muted-foreground" />}
      </Pressable>
      {isOpen ? (
        <View className="pb-1">
          {row.lines.map((does, i) => (
            <LineRow key={does.line.key} row={does} divided={i > 0} monthName={name} />
          ))}
          {row.add ? (
            <Pressable accessibilityRole="button" onPress={row.add} className="ml-14 mr-4 min-h-11 flex-row items-center gap-2 border-t border-border/60" style={rowRule}>
              <Plus size={14} className="text-muted-foreground" />
              <Text className="text-sm text-muted-foreground">{income ? 'Add income' : 'Add a cost'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}


function LineRow({ row: does, divided, monthName: name }: { row: CostBoardLine; divided: boolean; monthName: string }) {
  const { line: l, move, away } = does;
  const rowRule = usePopRowRule();
  const focused = React.useContext(FocusLineContext);
  const ghost = costLineIsGhost(l);
  const { pop } = useThemeMaterial();
  const meta = lineMeta(l, name);
  const SourceIcon = l.source ? SOURCE_ICON[l.source] : null;
  const pressable = l.kind !== 'usual';
  const row = (
    <Pressable
      accessibilityRole={pressable ? 'button' : undefined}
      accessibilityHint={pressable ? 'Hold for more. Swipe right to move it.' : undefined}
      accessibilityActions={pressable ? [{ name: 'longpress', label: 'More' }, ...(move ? [{ name: 'activate-move', label: 'Move to another category' }] : [])] : undefined}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? does.sheet() : e.nativeEvent.actionName === 'activate-move' ? move?.() : undefined)}
      disabled={!pressable}
      onPress={does.open}
      className="bg-card pl-14 pr-4"
      style={pop ? POP_LINE : undefined}
    >
      <View className={cn('min-h-[52px] flex-row items-center gap-3 py-2', divided && 'border-t border-border/60')} style={divided ? rowRule : undefined}>
      {pop ? <CategoryChip category={l.item?.category ?? null} keyword={l.name} /> : null}
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <Text numberOfLines={1} className={cn('min-w-0 shrink text-sm font-medium', ghost ? 'italic text-muted-foreground' : 'text-foreground')}>
            {l.name}
          </Text>
          {costLineRepeats(l) ? (
            <Repeat size={11} className="text-muted-foreground" />
          ) : null}
          {SourceIcon ? <SourceIcon size={11} className="text-muted-foreground" /> : null}
        </View>
        {meta ? (
          <Text numberOfLines={1} className={cn('text-xs', LINE_META_CLASS[lineMetaTone(l)])} style={TABULAR}>
            {meta}
          </Text>
        ) : null}
      </View>
      <View className="items-end">
        <Text className={cn('text-sm', ghost ? 'italic text-muted-foreground' : 'text-foreground')} style={TABULAR}>
          {costLineAmountLabel(l)}
        </Text>
        {l.paidCents > 0 && l.toComeCents > 0 ? (
          <Text className="text-xs text-muted-foreground" style={TABULAR}>~{formatMoney(l.toComeCents)} to come</Text>
        ) : null}
      </View>
      {l.kind === 'shop' ? <ChevronRight size={14} className="text-muted-foreground" /> : null}
      </View>
      <LineComment l={l} />
    </Pressable>
  );
  if (!pressable) return row;
  return (
    <FocusTarget focused={!!focused && l.item?.id === focused}>
    <SwipeActions
      onLongPress={does.sheet}
      onSwipeRight={move}
      right={move ? { bg: 'bg-muted', activeBg: 'bg-muted-foreground/30', icon: <ArrowRight size={16} className="text-foreground" />, label: 'Move' } : undefined}
      onSwipeLeft={away?.run}
      left={
        away
          ? { bg: 'bg-muted', activeBg: 'bg-muted-foreground/30', icon: away.kind === 'hide' ? <EyeOff size={16} className="text-foreground" /> : <Archive size={16} className="text-foreground" />, label: away.label }
          : undefined
      }
    >
      {row}
    </SwipeActions>
    </FocusTarget>
  );
}

/** HOUP-894 (badge B): the line's newest comment under it; a tap opens its comments. */
function LineComment({ l }: { l: CostMonthLine }) {
  const { currentUserId, memberProfiles } = useDataCache();
  const item = l.item && l.kind !== 'shop' ? { id: l.item.id, groupId: l.item.group_id, title: l.name } : null;
  const line = useRowCommentLine(getCurrentSupabaseClient(), 'cost', item, currentUserId, memberProfiles);
  return line ? (
    <View className="pb-2">
      <CommentLine {...line} />
    </View>
  ) : null;
}

/** A shop's payments in the month, newest first; a tap opens the payment's sheet. */
function ShopSheet({
  line,
  month,
  items,
  nameOf,
  onClose,
  onOpenItem,
  onSetAmount,
  onMove,
}: {
  line: CostMonthLine | null;
  month: string;
  items: CostItem[];
  nameOf: (userId: string) => string;
  onClose: () => void;
  onOpenItem: (item: CostItem) => void;
  onSetAmount: (item: CostItem, cents: number) => void;
  /** Opens the category picker for the whole shop; null when it can't move. */
  onMove: (() => void) | null;
}) {
  const rowRule = usePopRowRule();
  const { rows, error, openId, setOpenId, apply, madeCost, refresh, open: t } = useShopPayments(upBankApi, line, month, items);
  const now = new Date();

  return (
    <>
      <BottomSheet open={!!line && !openId} onOpenChange={(o) => { if (!o) onClose(); }} className="max-h-[80%] pb-3">
        <View className="gap-2 px-4 pb-2">
          <View className="flex-row items-baseline justify-between gap-2">
            <Text numberOfLines={1} className="min-w-0 flex-1 font-heading text-title font-semibold text-foreground">
              {line?.name}
            </Text>
            <Text className="text-title font-semibold text-foreground" style={TABULAR}>
              {line ? formatMoney(line.paidCents) : ''}
            </Text>
          </View>
          <Text className="text-caption text-muted-foreground">
            {monthLongName(month)} · {line?.count ?? 0} payment{line?.count === 1 ? '' : 's'}
          </Text>
          {onMove ? (
            <Pressable accessibilityRole="button" onPress={onMove} className="min-h-10 justify-center">
              <Text className="text-sm font-medium text-primary">Move the shop to another category</Text>
            </Pressable>
          ) : line?.item ? (
            <Pressable accessibilityRole="button" onPress={() => { const it = line.item!; onClose(); onOpenItem(it); }} className="min-h-10 justify-center">
              <Text className="text-sm font-medium text-primary">Change its category</Text>
            </Pressable>
          ) : null}
          {error ? <Text className="text-xs text-destructive">{error}</Text> : null}
          {!rows ? (
            <Text className="py-2 text-sm text-muted-foreground">Reading payments…</Text>
          ) : (
            <View className="rounded-2xl bg-muted/30 px-3">
              {rows.map((r, i) => (
                <Pressable key={r.id} accessibilityRole="button" onPress={() => setOpenId(r.id)} className={cn('min-h-12 flex-row items-center gap-3 py-2', i > 0 && 'border-t border-border/60')} style={i > 0 ? rowRule : undefined}>
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm text-foreground">{bankDayLabel(r.occurredAt, now)}</Text>
                    <Text numberOfLines={1} className="text-xs text-muted-foreground">
                      {[r.accountName, r.pending ? 'pending' : null, r.mine ? null : nameOf(r.userId)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Text className={cn('text-sm', r.amountCents > 0 ? 'text-success' : 'text-foreground')} style={TABULAR}>
                    {r.amountCents > 0 ? '+' : ''}
                    {formatMoney(Math.abs(r.amountCents))}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </BottomSheet>
      <TransactionSheet
        t={t}
        items={items}
        owner={t && !t.mine ? nameOf(t.userId) : null}
        onClose={() => setOpenId(null)}
        onPatch={(patch) => {
          if (t) void apply(t.id, patch);
        }}
        onMadeCost={madeCost}
        onOpenItem={(item) => {
          setOpenId(null);
          onClose();
          onOpenItem(item);
        }}
        onSetAmount={onSetAmount}
        onShopMoved={refresh}
      />
    </>
  );
}
