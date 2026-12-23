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
} from '@homeup/ui/src/icons';
import { AddButton, ArriveView, BottomSheet, CardBox, CommentLine, ListGroup, SheetLinkRow, Cheer, CheerGlow, MeterTrack, SwipeActions, Text, cn, haptics, PopHeroMark, toast, usePopInk, usePopMeter, useThemeMaterial, usePopRowRule, PageHead, HeadText, HeadView, usePageHeadFolded } from '@homeup/ui';

// Pop: the month bar is the thick one (the mock's Costs bar).
const POP_COST_BAR = { height: 20 } as const;
// Pop: a cost line wears its own picture, so it steps in less far.
const POP_LINE = { paddingLeft: 30 } as const;
import {
  RowCommentsProvider,
  type RowComments,
  MOTION_DURATIONS_MS,
  openCommentsSheet,
  costLineItemIds,
  useRowCommentLine,
  CADENCE_LABEL,
  bankDayLabel,
  costCategoryLabel,
  formatMoney,
  openAssistantPopup,
  useCostsOverview,
  useUpOverview,
  useShopPayments,
  moveBankPayment,
  costsSummaryAsk,
  costCategoryKey,
  costDayLabel,
  lineMeta,
  lineRanks,
  monthBar,
  foldBarCategories,
  monthLongName,
  monthShortName,
  goalStatus,
  useUnderGoalCheer,
  moneyFlow,
  signedMoney,
  type CostCategory,
  type CostItem,
  type CostMonth,
  type CostMonthCategory,
  type CostMonthLine,
  canHideCostLine,
  costCategoryMenu,
  costLineAmountLabel,
  costLineCategory,
  costMoveKind,
  costRowMenu,
  hideShopMonthWithUndo,
  likelyCostCategories,
  moveCostLineWithUndo,
  useCostCategoryChoices,
  useModules,
  type RecentSpendPrefs,
  type SpendingTransaction,
  categoryTrends,
  costKpis,
  type CategoryTrend,
  type ScreenPanelsApi,
  POP_COST_FILL,
  COST_SCOPE_OPTIONS,
  COST_LINE_SHADES,
  type CategoryPick,
  type CostRowSheetState,
  type CostInsightsCardProps,
  latestCategory,
  useHelperOn, undoToast
} from '@homeup/core';
import { CategoryPickerSheet } from './category-picker';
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
/** Months the chart shows: nine back, this one, two ahead. */
const CHART_HEIGHT = 84;

/** The cost line a link opened Costs at (`?focus=<id>`): its row scrolls into view and flashes. */
const FocusLineContext = React.createContext<string | null>(null);

export interface CostsOverviewProps {
  /** A link opened Costs at this cost line (`?focus=<id>`, the Assistant's rows). */
  focusId?: string | null;
  /** This person's panels above the categories (screen-panels.ts). */
  panels: ScreenPanelsApi;
  items: CostItem[];
  /** The monthly goal in cents, null when none is set. */
  goalCents: number | null;
  /** Costs settings (module-settings.ts): the More menu's last row and the goal on the total open it. Null when there is nothing to set. */
  onOpenSettings: { label: string; open: () => void } | null;
  onOpenItem: (item: CostItem) => void;
  onAdd: (category?: CostCategory) => void;
  onArchive: (item: CostItem, archived: boolean) => void;
  /** The ⋯ menu: every payment, as a plain list. Null when no payments come in. */
  onOpenPayments: (() => void) | null;
  /** Archive is offered (the server has 'costs.redesign'). */
  canArchive: boolean;
  nameOf: (userId: string) => string;
  onSetAmount: (item: CostItem, cents: number) => void;
  /** Saves a change to a cost line (a move to another category). */
  onPatchItem: (item: CostItem, patch: Partial<CostItem>) => void;
  /** The page's scroller, for a link that opens Costs at one line. */
  scrollRef: React.RefObject<ScrollView | null>;
  /** Rendered between the categories and the end of the page (suggestions). */
  footer?: React.ReactNode;
  /** The money-insights module's "Worth a look" card, shown on this month; null when it's off. */
  insights?: Pick<CostInsightsCardProps, 'marks' | 'onMarks' | 'onRemind'> | null;
  /** "Summarise <month>" in the ⋯ menu; false with the Assistant off. */
  canSummarise?: boolean;
  /** Recent spending on the Latest card: the person's windows and whether bills count (set in Costs settings). */
  recentPrefs?: RecentSpendPrefs;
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

export function CostsOverview(props: CostsOverviewProps) {
  const insets = useSafeAreaInsets();
  const { items, goalCents, onOpenSettings, onOpenItem, onAdd, onArchive, onOpenPayments, canArchive } = props;
  const { scope, setScope, data, ready } = useUpOverview();
  const { months, month, name, setPicked, open, toggle, focus, setFocus, toggleFocus, openCategory: showCategory } = useCostsOverview(items, props.focusId ?? null);
  const [shop, setShop] = React.useState<CostMonthLine | null>(null);
  const [rowSheet, setRowSheet] = React.useState<CostRowSheetState | null>(null);
  const [pick, setPick] = React.useState<CategoryPick | null>(null);
  const [moreOpen, setMoreOpen] = React.useState(false);
  // The Money helper's row in More (its brief loads only while More is open).
  const helperOn = useHelperOn('costs');
  const [panelsOpen, setPanelsOpen] = React.useState(false);
  // Hearth §8 "Cheer burst": a finished month under its goal cheers once per device, on its number and its bar.
  // Only once the bank's payments are in: the lines alone can look under the goal and use the cheer up.
  const cheer = useUnderGoalCheer(month, ready ? goalCents : null);
  const { reload } = useUpOverview();
  const quickMove = useModules().server('costs.quick-move');
  const choices = useCostCategoryChoices();
  // HOUP-894: every cost line's newest comment, in one load for the month.
  // RowCommentsProvider owns the load, so its answer redraws only the lines
  // that show a comment, not the whole page (HOUP-967).
  const lineItemIds = React.useMemo(() => costLineItemIds(month), [month]);
  const lineComments = React.useRef<RowComments>(null);
  const kpis = React.useMemo(() => costKpis({ months, month, items, goalCents }), [months, month, items, goalCents]);
  const trends = React.useMemo(() => categoryTrends(months, month), [months, month]);
  // Pop (audit pick charts B): the two categories the chart names; the budget bar uses the same three colours.
  const keptCats = React.useMemo(() => foldBarCategories(months.map((m) => monthBar(m, null, new Map()))).kept, [months]);


  // Stable, so the chart (memo) redraws only when its months or pick change.
  const pickMonth = React.useCallback((k: string) => { haptics.select(); setPicked(k); }, [setPicked]);
  const clearFocus = React.useCallback(() => setFocus(null), [setFocus]);

  // An insight's "Show the category": this month, with that category open.
  const openCategory = (category: CostCategory | null) => {
    showCategory(category);
  };

  const openRoute = useOpenRoute();
  const ask = (question: string) => {
    if (!openAssistantPopup({ ask: question })) openRoute(`/assistant/new?kind=quick&ask=${encodeURIComponent(question)}`);
  };

  const deps = { patchItem: props.onPatchItem, api: upBankApi, reload };
  // A move says where the row went, with Undo back to where it was.
  const move = (l: CostMonthLine, inCategory: CostCategory | null, to: CostCategory) => {
    moveCostLineWithUndo(l, inCategory, to, quickMove, deps)
      .then(({ message, undo }) => {
        haptics.success();
        toast.message(message, {
          duration: 5000,
          action: undo ? { label: 'Undo', onPress: () => void undo().catch(() => toast.error("Couldn't move it back.")) } : undefined,
        });
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Couldn't move it."));
  };
  const hide = (l: CostMonthLine) => {
    haptics.remove();
    hideShopMonthWithUndo(l, month.month, name, { api: upBankApi, reload })
      .then((done) => {
        if (!done) return;
        undoToast(done.message, () => void done.undo?.(), { ms: 5000 });
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Couldn't hide it."));
  };
  const pickFor = (l: CostMonthLine, c: CostMonthCategory) => {
    const current = costLineCategory(l, c.category);
    haptics.select();
    setPick({ title: `Move ${l.name}`, current, likely: likelyCostCategories(l, current, month, choices), onPick: (to) => move(l, c.category, to) });
  };
  // The glance card: the latest payments and the insights, one page each.
  const lineById = React.useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const movePayment = (t: SpendingTransaction, to: CostCategory, wholeShop: boolean) => {
    moveBankPayment(upBankApi, t, to, wholeShop)
      .then((message) => {
        haptics.success();
        reload();
        toast.message(message);
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Couldn't move it."));
  };
  const pickPayment = (t: SpendingTransaction) => {
    const current = latestCategory(t, t.costItemId ? lineById.get(t.costItemId) : undefined);
    haptics.commit();
    setPick({
      title: `Move ${t.description}`,
      current,
      likely: likelyCostCategories({ sourceCategory: t.category }, current, month, choices),
      scope: { label: `Every payment at ${t.description}`, hint: 'Off moves this payment only' },
      onPick: (to, whole) => movePayment(t, to, whole),
    });
  };
  const canHide = (l: CostMonthLine) => canHideCostLine(l, quickMove);
  const lineMenu = (l: CostMonthLine, c: CostMonthCategory) => {
    haptics.commit();
    setRowSheet({
      category: costLineCategory(l, c.category),
      amount: costLineAmountLabel(l),
      meta: [costCategoryLabel(costLineCategory(l, c.category)), lineMeta(l, name)].filter(Boolean).join(' · '),
      menu: costRowMenu({
        line: l,
        category: c.category,
        choices,
        monthName: name,
        quickMove,
        onMove: (to) => move(l, c.category, to),
        onPayments: l.kind === 'shop' && l.vendor ? () => setShop(l) : null,
        onEdit: onOpenItem,
        onAsk: ask,
        onArchive: canArchive ? onArchive : null,
        onHide: canHide(l) ? () => hide(l) : null,
        // Once the menu sheet has gone, so two sheets never overlap.
        onComments: (item) => setTimeout(() => openCommentsSheet({ kind: 'cost', entityId: item.id, title: item.name, onChanged: () => lineComments.current?.refresh() }), MOTION_DURATIONS_MS.exit),
        commentCount: l.item ? (lineComments.current?.counts[l.item.id] ?? 0) : 0,
      }),
    });
  };
  const categoryMenu = (c: CostMonthCategory) => {
    haptics.commit();
    setRowSheet({ category: c.category, amount: formatMoney(c.paidCents), meta: name, menu: costCategoryMenu({ category: c.category, monthName: name, onAsk: ask, onAdd }) });
  };

  return (
    <RowCommentsProvider supabase={getCurrentSupabaseClient()} table="cost_item_comments" fkColumn="cost_item_id" entityIds={lineItemIds} handle={lineComments}>
    <FocusLineContext.Provider value={props.focusId ?? null}>
    <PageScroll
      ref={props.scrollRef}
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
                      onPress={() => {
                        if (!on) haptics.select();
                        setScope(o.value);
                      }}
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
              <AddButton onPress={() => onAdd()} accessibilityLabel="Add a cost" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="More"
                onPress={() => setMoreOpen(true)}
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
      {!ready ? (
        <Waiting />
      ) : (
        <>
        <HeroMeter month={month} kept={keptCats} goalCents={goalCents} cheer={cheer} focus={focus} onFocus={(k) => { haptics.select(); toggleFocus(k); }} />
        {props.panels.arranged.filter((p) => p.shown).map((p) => (
          <React.Fragment key={p.id}>
            {p.id === 'kpis' ? (
              month.categories.length > 0 && <CostKpiGrid kpis={kpis} current={month.when === 'current'} />
            ) : p.id === 'chart' ? (
              <MonthChart months={months} picked={month.month} goalCents={goalCents} onPick={pickMonth} focus={focus} onClearFocus={clearFocus} />
            ) : p.id === 'glance' ? (
            <CostsGlanceCard
              items={items}
              goalCents={goalCents}
              current={month.when === 'current'}
              recentPrefs={props.recentPrefs}
              insights={props.insights ?? null}
              onOpenPayments={() => onOpenPayments?.()}
              onHoldPayment={quickMove ? pickPayment : null}
              onSettings={onOpenSettings?.open ?? null}
              onOpenItem={onOpenItem}
              onOpenCategory={openCategory}
            />
            ) : null}
          </React.Fragment>
        ))}

        {quickMove && month.when === 'current' ? (
          <ToSortCard
            month={month}
            monthName={name}
            choices={choices}
            onSort={(l, to) => move(l, null, to)}
            onOther={(l, _guess, then) => {
              haptics.select();
              setPick({ title: `Where does ${l.name} go?`, current: null, likely: likelyCostCategories(l, null, month, choices), onPick: (to) => { then(); move(l, null, to); } });
            }}
          />
        ) : null}

        {month.categories.length === 0 ? (
          <Text className="px-1 text-sm text-muted-foreground">
            {data || items.length ? `Nothing in ${name} yet.` : 'No costs yet. Add your rent, bills and shopping, or connect a bank in Settings.'}
          </Text>
        ) : (
          <ArriveView className="gap-2">
            <View className="flex-row justify-between px-1">
              <Text className={LABEL}>Categories</Text>
              <Text className={LABEL}>{month.when === 'past' ? 'Paid' : 'Paid · to come'}</Text>
            </View>
            <CardBox className={CARD}>
              {month.categories.filter((c) => !focus || costCategoryKey(c.category) === focus).map((c, n) => (
                <CategoryRow
                  key={c.category ?? 'none'}
                  c={c}
                  divided={n > 0}
                  isOpen={!!focus || open.has(c.category ?? 'none')}
                  monthName={name}
                  onToggle={() => toggle(c.category ?? 'none')}
                  trend={trends.get(costCategoryKey(c.category))}
                  onLongPress={() => categoryMenu(c)}
                  onLine={(l) => (l.kind === 'shop' ? setShop(l) : l.item ? onOpenItem(l.item) : undefined)}
                  onLineLong={(l) => lineMenu(l, c)}
                  onLineMove={(l) => pickFor(l, c)}
                  onLineAway={(l) => (canHide(l) ? hide(l) : canArchive && l.item && l.kind !== 'shop' ? onArchive(l.item, !l.item.archived) : undefined)}
                  canMove={(l) => !!costMoveKind(l, quickMove)}
                  awayOf={(l) => (canHide(l) ? 'hide' : canArchive && l.item && l.kind !== 'shop' ? 'archive' : null)}
                  onAdd={c.category ? () => onAdd(c.category as CostCategory) : undefined}
                />
              ))}
            </CardBox>
          </ArriveView>
        )}

        {month.income ? (
          <View className="gap-2">
            <Text className={cn(LABEL, 'px-1')}>Money in · not counted in costs</Text>
            <CardBox className={CARD}>
              <CategoryRow
                c={month.income}
                divided={false}
                isOpen={open.has('income')}
                monthName={name}
                onToggle={() => toggle('income')}
                onLongPress={() => categoryMenu(month.income!)}
                onLine={(l) => (l.kind === 'shop' ? setShop(l) : l.item ? onOpenItem(l.item) : undefined)}
                onLineLong={(l) => lineMenu(l, month.income!)}
                onLineMove={(l) => pickFor(l, month.income!)}
                onLineAway={(l) => (canHide(l) ? hide(l) : undefined)}
                canMove={(l) => !!costMoveKind(l, quickMove)}
                awayOf={(l) => (canHide(l) ? 'hide' : null)}
                onAdd={() => onAdd('income')}
                income
              />
            </CardBox>
          </View>
        ) : null}
        </>
      )}

      {props.footer}

      <ShopSheet
        line={shop}
        month={month.month}
        items={items}
        nameOf={props.nameOf}
        onClose={() => setShop(null)}
        onOpenItem={onOpenItem}
        onSetAmount={props.onSetAmount}
        onMove={
          shop && costMoveKind(shop, quickMove)
            ? () => {
                const l = shop;
                const c = month.categories.find((x) => x.lines.some((y) => y.key === l.key)) ?? month.income;
                setShop(null);
                if (c) setTimeout(() => pickFor(l, c), 0);
              }
            : null
        }
      />

      <CostRowSheet state={rowSheet} choices={choices} onClose={() => setRowSheet(null)} />
      <CategoryPickerSheet pick={pick} choices={choices} onClose={() => setPick(null)} />

      <PanelsSheet open={panelsOpen} onOpenChange={setPanelsOpen} panels={props.panels} />
      <BottomSheet open={moreOpen} onOpenChange={setMoreOpen} className="pb-3">
        <View className="gap-1 px-4 pb-2">
          {canArchive && !month.income ? (
            <>
              <Text className={cn(LABEL, 'px-1 pt-1')}>{name}</Text>
              <ListGroup bordered={false} className="overflow-hidden rounded-2xl bg-muted/40">
                <SheetLinkRow Icon={Wallet} label="Add income" hint="Pay or other money in. It never counts as a cost." onPress={() => { setMoreOpen(false); onAdd('income'); }} />
              </ListGroup>
            </>
          ) : null}
          <Text className={cn(LABEL, 'px-1', canArchive && !month.income ? 'pt-3' : 'pt-1')}>Look closer</Text>
          <ListGroup bordered={false} className="overflow-hidden rounded-2xl bg-muted/40">
            {onOpenPayments ? <SheetLinkRow Icon={List} label="All payments" hint="Every payment as a list, to search and move." onPress={() => { setMoreOpen(false); onOpenPayments(); }} /> : null}
            {props.canSummarise ? (
              <SheetLinkRow Icon={Sparkles} label={`Summarise ${name}`} onPress={() => { setMoreOpen(false); ask(costsSummaryAsk(name)); }} />
            ) : null}
            {/* The Money helper lives in More, with its count; its brief loads only while More is open. */}
            {helperOn ? <HelperMenuRow module="costs" onOpen={() => setMoreOpen(false)} /> : null}
            <SheetLinkRow Icon={MessageSquare} label="Ask the assistant" onPress={() => { setMoreOpen(false); ask(`Help me make sense of my costs in ${name}.`); }} />
            <SheetLinkRow Icon={LayoutDashboard} label="Panels" hint="Pick what shows above the categories." onPress={() => { setMoreOpen(false); setPanelsOpen(true); }} />
          </ListGroup>
          {onOpenSettings ? (
            <ListGroup bordered={false} className="mt-3 overflow-hidden rounded-2xl bg-muted/40">
              <SheetLinkRow Icon={Settings} label={onOpenSettings.label} onPress={() => { setMoreOpen(false); onOpenSettings.open(); }} />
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
  const segments = month.categories.filter((c) => c.paidCents > 0);
  const popMeter = usePopMeter();
  const { look } = useThemeMaterial();
  const popFill = (c: CostCategory | null) => (kept.includes(c) ? POP_COST_FILL[c ?? 'rest'] : look.onBlock);
  const max = Math.max(goalCents ?? 0, month.expectedCents, 1);
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%` as const;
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
                style={[{ width: `${(c.paidCents / Math.max(month.paidCents, 1)) * 100}%` }, popMeter && { backgroundColor: popFill(c.category), borderRightWidth: 2, borderColor: look.black }]}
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
  const ranks = React.useMemo(() => lineRanks(months, focus), [months, focus]);
  const { pop, look } = useThemeMaterial();
  const ink = usePopInk();
  const bars = months.map((m) => monthBar(m, focus, ranks));
  const max = Math.max(focus ? 0 : goalCents ?? 0, ...bars.map((b) => b.paid + b.toCome), 1);
  const h = (v: number) => Math.round((v / max) * CHART_HEIGHT);
  const pickedBar = bars[months.findIndex((m) => m.month === picked)];
  // Pop (audit pick charts B): at most three colours, named in a legend.
  const folded = pop && !focus ? foldBarCategories(bars) : null;
  const foldColour = (k: CostCategory | null | 'rest') => (k === 'rest' ? look.onBlock : POP_COST_FILL[k ?? 'rest']);
  const focusLabel = focus ? costCategoryLabel(focus === 'none' ? null : (focus as CostCategory)) : null;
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
  c,
  divided,
  isOpen,
  monthName: name,
  onToggle,
  onLongPress,
  onLine,
  onLineLong,
  onLineMove,
  onLineAway,
  canMove,
  awayOf,
  onAdd,
  income,
  trend,
}: {
  c: CostMonthCategory;
  divided: boolean;
  isOpen: boolean;
  monthName: string;
  onToggle: () => void;
  onLongPress: () => void;
  onLine: (l: CostMonthLine) => void;
  onLineLong: (l: CostMonthLine) => void;
  /** Swipe right: pick a category. */
  onLineMove: (l: CostMonthLine) => void;
  /** Swipe left: hide a shop's payments, or archive a cost. */
  onLineAway: (l: CostMonthLine) => void;
  canMove: (l: CostMonthLine) => boolean;
  awayOf: (l: CostMonthLine) => 'hide' | 'archive' | null;
  onAdd?: () => void;
  income?: boolean;
  /** Its usual month and change (cost-dashboard.ts). */
  trend?: CategoryTrend;
}) {
  const rowRule = usePopRowRule();
  const payments = c.lines.filter((l) => l.kind === 'shop').reduce((s, l) => s + l.count, 0);
  const shops = c.lines.filter((l) => l.kind === 'shop').length;
  const due = c.lines.filter((l) => l.kind === 'recurring' && l.toComeCents > 0 && l.paidCents === 0);
  const meta = [
    payments ? `${payments} payment${payments === 1 ? '' : 's'}${shops > 1 ? ` · ${shops} shops` : ''}` : null,
    due.length === 1 && due[0].date ? `Due ${costDayLabel(due[0].date)}` : due.length > 1 ? `${due.length} due` : null,
    !payments && !due.length ? `${c.lines.filter((l) => l.kind !== 'usual').length} cost${c.lines.length === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View className={cn(divided && 'border-t border-border/60')} style={divided ? rowRule : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        onPress={onToggle}
        onLongPress={onLongPress}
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
            {formatMoney(c.paidCents)}
          </Text>
          {c.toComeCents > 0 ? (
            <Text className="text-xs text-muted-foreground" style={TABULAR}>
              ~{formatMoney(c.toComeCents)} to come
            </Text>
          ) : null}
        </View>
        {isOpen ? <ChevronDown size={16} className="text-muted-foreground" /> : <ChevronRight size={16} className="text-muted-foreground" />}
      </Pressable>
      {isOpen ? (
        <View className="pb-1">
          {c.lines.map((l, i) => (
            <LineRow
              key={l.key}
              l={l}
              divided={i > 0}
              monthName={name}
              onPress={() => onLine(l)}
              onLongPress={() => onLineLong(l)}
              onMove={canMove(l) ? () => onLineMove(l) : undefined}
              away={awayOf(l)}
              onAway={() => onLineAway(l)}
            />
          ))}
          {onAdd ? (
            <Pressable accessibilityRole="button" onPress={onAdd} className="ml-14 mr-4 min-h-11 flex-row items-center gap-2 border-t border-border/60" style={rowRule}>
              <Plus size={14} className="text-muted-foreground" />
              <Text className="text-sm text-muted-foreground">{income ? 'Add income' : 'Add a cost'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function LineRow({
  l,
  divided,
  monthName: name,
  onPress,
  onLongPress,
  onMove,
  away,
  onAway,
}: {
  l: CostMonthLine;
  divided: boolean;
  monthName: string;
  onPress: () => void;
  onLongPress: () => void;
  onMove?: () => void;
  away: 'hide' | 'archive' | null;
  onAway: () => void;
}) {
  const rowRule = usePopRowRule();
  const focused = React.useContext(FocusLineContext);
  const ghost = l.kind === 'usual' || l.kind === 'target' || (l.paidCents === 0 && l.toComeCents > 0);
  const { pop } = useThemeMaterial();
  const meta = lineMeta(l, name);
  const SourceIcon = l.source === 'up' ? Landmark : l.source === 'csv' ? FileText : l.source === 'manual' ? PenLine : null;
  const pressable = l.kind !== 'usual';
  const row = (
    <Pressable
      accessibilityRole={pressable ? 'button' : undefined}
      accessibilityHint={pressable ? 'Hold for more. Swipe right to move it.' : undefined}
      accessibilityActions={pressable ? [{ name: 'longpress', label: 'More' }, ...(onMove ? [{ name: 'activate-move', label: 'Move to another category' }] : [])] : undefined}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? onLongPress() : e.nativeEvent.actionName === 'activate-move' ? onMove?.() : undefined)}
      disabled={!pressable}
      onPress={onPress}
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
          {l.kind === 'recurring' || (l.item && l.kind === 'cost' && l.item.cadence !== 'one_off') ? (
            <Repeat size={11} className="text-muted-foreground" />
          ) : null}
          {SourceIcon ? <SourceIcon size={11} className="text-muted-foreground" /> : null}
        </View>
        {meta ? (
          <Text numberOfLines={1} className={cn('text-xs', l.kind === 'recurring' && l.toComeCents > 0 && !l.paidCents ? 'text-warning' : l.kind === 'recurring' && l.paidCents > 0 ? 'text-success' : 'text-muted-foreground')} style={TABULAR}>
            {meta}
          </Text>
        ) : null}
      </View>
      <View className="items-end">
        <Text className={cn('text-sm', ghost ? 'italic text-muted-foreground' : 'text-foreground')} style={TABULAR}>
          {l.paidCents > 0 ? formatMoney(l.paidCents) : l.toComeCents > 0 ? `~${formatMoney(l.toComeCents)}` : l.item ? formatMoney(l.item.amount) : ''}
          {l.item && l.kind !== 'shop' && l.item.cadence !== 'one_off' && l.paidCents === 0 ? CADENCE_LABEL[l.item.cadence] : ''}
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
      onLongPress={onLongPress}
      onSwipeRight={onMove}
      right={onMove ? { bg: 'bg-muted', activeBg: 'bg-muted-foreground/30', icon: <ArrowRight size={16} className="text-foreground" />, label: 'Move' } : undefined}
      onSwipeLeft={away ? onAway : undefined}
      left={
        away === 'hide'
          ? { bg: 'bg-muted', activeBg: 'bg-muted-foreground/30', icon: <EyeOff size={16} className="text-foreground" />, label: 'Hide' }
          : away === 'archive'
            ? { bg: 'bg-muted', activeBg: 'bg-muted-foreground/30', icon: <Archive size={16} className="text-foreground" />, label: l.item?.archived ? 'Bring back' : 'Archive' }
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
  const { rows, error, openId, setOpenId, apply, madeCost, refresh, open: t } = useShopPayments(upBankApi, line, month);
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
