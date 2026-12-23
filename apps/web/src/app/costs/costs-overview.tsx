'use client';

// Costs, redesigned (Guy's spec, Oct 22): one page for a month. On top, what
// was spent out of the goal and what the month should end at; income and what
// should be left when there is income; a chart of the months (picking one sets
// the whole page to it); then the categories, each opening in place to its
// shops, recurring costs and costs added by hand, with what's still to come.
// Every number comes from core costMonth (cost-month.ts), the same function
// Home, the digest and the assistant read. A row's source is an icon only: a
// bank for a connector, a pen for one added by hand. A row moves to another
// category in two steps (Guy, 2026-10-23): right-click (a hold on touch) for
// its menu (core costRowMenu, "Move to" on top), or swipe right for the likely
// categories first. Swipe left hides a shop's payments for the month, or
// archives a cost. Phone twin: apps/mobile/src/features/costs/costs-overview.tsx.

import { Fragment, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { WithHelperEntry } from '@/components/helper-button';
import { CommentLine } from '@/components/comment-line';
import { useDataCache } from '@/lib/data-cache';
import { createClient } from '@/lib/supabase/client';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Landmark,
  LayoutDashboard,
  List,
  MessageSquare,
  MoreHorizontal,
  PenLine,
  Plus,
  Repeat,
  Settings,
  Sparkles,
  Wallet,
  type IconComponent,
} from "@/components/ui/icons";
import {
  RowCommentsProvider,
  useRowCommentLine,
  CATEGORY_COLOR,
  bankDayLabel,
  costCategoryLabel,
  formatMoney,
  useCostsBoard,
  type CostBoardCategory,
  type CostsPage,
  useShopPayments,
  costCategoryKey,
  lineMeta,
  lineMetaTone,
  LINE_META_CLASS,
  monthChart,
  monthMeterShare,
  COST_SOURCE_LABEL,
  costLineRepeats,
  isPopTheme,
  monthLongName,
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
  COST_SCOPE_OPTIONS,
  COST_LINE_SHADES,
  categoryAmounts,
  categoryMeta,
} from '@homeup/core';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { upBankApi } from '@/lib/up-bank-client';
import { cn } from '@/lib/utils';
import { useTheme } from '@/components/theme-provider';
import { CategoryGlyph } from './category-glyph';
import { ChangeChip, CostKpiStrip, Spark } from './cost-desk';
import { PanelsSheet } from '@/components/panels-sheet';
import { ToSortCard } from './to-sort-card';
import { CostsGlanceCard } from './costs-glance';
import { GoalStatusLines } from './goal-status';
import { TransactionSheet } from './money-view';
import { CategoryPickerSheet } from './category-picker';
import { ArchivedCosts } from './archived-costs';
import { CostRowShell, CostRowSheet } from './cost-row-sheet';
import { Cheer, CheerGlow } from '@/components/ui/cheer-burst';
import { PageHead } from '@/components/ui/page-head';
import { AddButton } from '@/components/ui/add-button';
import { OfflineNote } from '@/components/ui/offline-note';

const LABEL = 'text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground';
const CARD = 'overflow-hidden rounded-3xl border border-border/60 bg-card shadow-[var(--card-shadow)]';
const SHEET =
  'max-h-[88dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-popover px-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-popover-foreground shadow-2xl shadow-black/50 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:pt-4';
const SOURCE_ICON: Record<string, IconComponent> = { up: Landmark, csv: FileText, manual: PenLine };
/** Months the chart shows: nine back, this one, two ahead. */
const CHART_HEIGHT = 96;

export interface CostsOverviewProps {
  /** The page around this one (core useCostsPage). */
  page: CostsPage;
  /** A link opened Costs at this cost line (`?focus=<id>`, the Assistant's rows): its category opens. */
  focusId?: string | null;
  /** Costs settings (module-settings.ts): the More menu's last row and the goal on the total open it. Null when there is nothing to set. */
  onOpenSettings: { label: string; open: () => void } | null;
  /** The ⋯ menu: every payment, as a plain list. Null when no payments come in. */
  onOpenPayments: (() => void) | null;
  /** Rendered after the categories (suggestions). */
  footer?: ReactNode;
  /** Wide screens put the summary on the left and the categories on the right. */
  wide?: boolean;
}

// Before the bank payments land: shapes where the total, chart and
// categories go, so no total shows that leaves the bank out.
function Waiting({ wide }: { wide?: boolean }) {
  const block = 'animate-pulse rounded-2xl bg-muted';
  const left = (
    <div className="space-y-5">
      <div className="space-y-3 px-1">
        <div className="h-3 w-24 animate-pulse rounded bg-muted" />
        <div className="h-10 w-40 animate-pulse rounded-lg bg-muted" />
        <div className="h-2 w-full animate-pulse rounded-full bg-muted" />
      </div>
      <div className={`h-40 ${block}`} />
    </div>
  );
  const right = (
    <div className="space-y-2">
      <p className="px-1 text-sm text-muted-foreground">Reading your bank payments</p>
      <div className={`h-56 ${block}`} />
    </div>
  );
  return wide ? (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start gap-8" aria-busy="true">
      {left}
      {right}
    </div>
  ) : (
    <div className="space-y-5" aria-busy="true">
      {left}
      {right}
    </div>
  );
}

export function CostsOverview({ page, focusId, onOpenSettings, onOpenPayments, footer, wide }: CostsOverviewProps) {
  const { items, goalCents, panels } = page;
  const router = useRouter();
  const board = useCostsBoard({ page, focusId, api: upBankApi, go: (href) => router.push(href), onOpenPayments, onOpenSettings });
  const { ready, scope, months, month, name, focus, cheer, choices, more, toSort } = board;
  // An insight's "Show the category": this month, that category open, scrolled to.
  const openCategory = (category: CostCategory | null) => {
    const id = board.openCategory(category);
    requestAnimationFrame(() => document.getElementById(`cost-cat-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const glance = (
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
      onOpenCategory={openCategory}
    />
  );

  const summary = (
    // On a phone the month's total is the page's head, and its bar sits close under it.
    <div className="space-y-5">
      <div className="space-y-2">
        {wide && <HeroTop month={month} goalCents={goalCents} cheer={cheer} onEditGoal={onOpenSettings?.open ?? null} />}
        <HeroMeter month={month} kept={board.keptCategories} goalCents={goalCents} cheer={cheer} focus={focus} onFocus={board.pickFocus} />
      </div>
      {panels.arranged.filter((p) => p.shown).map((p) => (
        <Fragment key={p.id}>
          {p.id === 'kpis' ? (
            month.categories.length > 0 && <CostKpiStrip kpis={board.kpis} current={month.when === 'current'} />
          ) : p.id === 'chart' ? (
            <MonthChart months={months} picked={month.month} goalCents={goalCents} onPick={board.pickMonth} focus={focus} onClearFocus={board.clearFocus} />
          ) : p.id === 'glance' && !wide ? glance : null}
        </Fragment>
      ))}
      {toSort && <ToSortCard month={month} monthName={name} choices={choices} onSort={toSort.sort} onOther={toSort.other} />}
    </div>
  );

  const categories = (
    <div className="space-y-5">
      {month.categories.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">{board.emptyText}</p>
      ) : (
        <div className="space-y-2">
          <div className="flex justify-between px-1">
            <h2 className={LABEL}>Categories</h2>
            <span className={LABEL}>{month.when === 'past' ? 'Paid' : 'Paid · to come'}</span>
          </div>
          <div className={CARD}>
            {board.categories.map((row, n) => (
              <CategoryRow key={row.id} row={row} divided={n > 0} monthName={name} when={month.when} wide={wide} />
            ))}
          </div>
        </div>
      )}

      {board.income ? (
        <div className="space-y-2">
          <h2 className={cn(LABEL, 'px-1')}>Money in · not counted in costs</h2>
          <div className={CARD}>
            <CategoryRow row={board.income} divided={false} monthName={name} when={month.when} income />
          </div>
        </div>
      ) : null}

      {footer}
      <ArchivedCosts items={page.archived} onOpen={page.openItem} onBringBack={(item) => page.archive(item, false)} />
    </div>
  );

  return (
    <RowCommentsProvider supabase={createClient()} table="cost_item_comments" fkColumn="cost_item_id" entityIds={board.commentIds} handle={board.comments}>
    <div className="space-y-5">
      <PageHead className={ready && !wide ? '!mb-2' : undefined}>
        <div className="flex items-center gap-1">
          {scope ? (
            <div data-head-part="fade" role="radiogroup" aria-label="Whose costs" className="flex flex-1 items-center gap-4">
              {COST_SCOPE_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={scope === o.value}
                  onClick={() => board.pickScope(o.value)}
                  className={cn(
                    'h-9 border-b-2 text-[15px] transition-colors',
                    scope === o.value ? 'border-foreground font-semibold text-foreground' : 'border-transparent font-medium text-muted-foreground hover:text-foreground',
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
          ) : (
            <span data-head-part="fade" className={cn(LABEL, 'flex-1')}>Costs</span>
          )}
          <div data-head-part="actions" className="flex items-center gap-1">
            <AddButton onClick={() => page.addCost()} ariaLabel="Add a cost" className="h-9" />
            <button
              type="button"
              aria-label="More"
              onClick={more.show}
              className="flex h-9 w-9 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>
          </div>
        </div>
        {ready && !wide && <HeroTop month={month} goalCents={goalCents} cheer={cheer} onEditGoal={onOpenSettings?.open ?? null} className="mt-5" />}
      </PageHead>
      {board.connected && <OfflineNote about="bank" />}

      {!ready ? (
        <Waiting wide={wide} />
      ) : wide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start gap-8">
          <div className="sticky top-4">{summary}</div>
          {/* Audit pick desk A: Worth a look sits under the categories, so the right column is not left empty. */}
          <div className="space-y-5">
            {categories}
            {panels.arranged.some((p) => p.id === 'glance' && p.shown) && glance}
          </div>
        </div>
      ) : (
        <>
          {summary}
          {categories}
        </>
      )}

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
      <BottomSheet open={more.open} onOpenChange={more.setOpen} overlayClassName="bg-black/40" className={SHEET} handleClassName="sm:hidden" popupProps={{ 'aria-label': 'More' }}>
        <div className="space-y-1 pb-2 pt-1">
          {more.addIncome ? (
            <>
              <h3 className={cn(LABEL, 'px-1')}>{name}</h3>
              <div className="overflow-hidden rounded-2xl bg-muted/40">
                <MenuRow Icon={Wallet} label="Add income" hint="Pay or other money in. It never counts as a cost." onClick={more.addIncome} />
              </div>
            </>
          ) : null}
          <h3 className={cn(LABEL, 'px-1', more.addIncome && 'pt-3')}>Look closer</h3>
          <div className="overflow-hidden rounded-2xl bg-muted/40">
            {more.payments ? <MenuRow Icon={List} label="All payments" hint="Every payment as a list, to search and move." onClick={more.payments} /> : null}
            {more.summarise ? <MenuRow Icon={Sparkles} label={more.summarise.label} divided={!!more.payments} onClick={more.summarise.run} /> : null}
            {more.helper ? (
              <WithHelperEntry module="costs">
                {(helper) => <MenuRow Icon={MessageSquare} label={helper.label} value={helper.detail ?? undefined} divided={!!more.payments || !!more.summarise} onClick={() => { more.setOpen(false); helper.open(); }} />}
              </WithHelperEntry>
            ) : null}
            <MenuRow Icon={MessageSquare} label="Ask the assistant" divided={!!more.payments || !!more.summarise || more.helper} onClick={more.ask} />
            <MenuRow Icon={LayoutDashboard} label="Panels" hint="Pick what shows above the categories." divided onClick={more.panels} />
          </div>
          {more.settings ? (
            <div className="mt-3 overflow-hidden rounded-2xl bg-muted/40">
              <MenuRow Icon={Settings} label={more.settings.label} onClick={more.settings.run} />
            </div>
          ) : null}
        </div>
      </BottomSheet>
    </div>
    </RowCommentsProvider>
  );
}

/** The page's lede: what the month cost, out of its goal. A press opens the goal. */
function HeroTop({ month, goalCents, cheer, onEditGoal, className }: { month: CostMonth; goalCents: number | null; cheer: number; onEditGoal: (() => void) | null; className?: string }) {
  const name = monthLongName(month.month);
  return (
    <div className={cn('space-y-2', className)}>
      <p data-head-part="fade" className={LABEL}>{month.when === 'future' ? `Expected in ${name}` : `Spent in ${name}`}</p>
      <button type="button" aria-label="Change the monthly goal" disabled={!onEditGoal} onClick={onEditGoal ?? undefined} className="flex items-baseline gap-2 text-left">
        <span data-head-part="num" className="inline-block">
          <Cheer play={cheer}>
            <span data-hero="" className="text-5xl font-extrabold tabular-nums tracking-tight text-foreground">
              {formatMoney(month.when === 'future' ? month.expectedCents : month.paidCents)}
            </span>
          </Cheer>
        </span>
        <span data-head-part="label" className="text-lg tabular-nums text-muted-foreground">{goalCents ? `of ${formatMoney(goalCents)}` : 'Set a goal'}</span>
      </button>
    </div>
  );
}

/** Under the total: the month's bar against the goal, what that means, and money in and left. */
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
  const [hover, setHover] = useState<string | null>(null);
  const { theme } = useTheme();
  const foldBar = isPopTheme(theme);
  const segments = spendBarParts(month);
  const pct = monthMeterShare(month, goalCents);
  const status = goalStatus(month, goalCents);
  const flow = moneyFlow(month);
  return (
    <>
      <div className="relative h-3 rounded-full bg-muted" onMouseLeave={() => setHover(null)}>
        {month.toComeCents > 0 ? (
          <div className="absolute inset-y-0 left-0 rounded-full border border-dashed border-foreground/50 bg-foreground/10" style={{ width: pct(month.expectedCents) }} />
        ) : null}
        <div className="absolute inset-y-0 left-0 flex overflow-hidden rounded-full" style={{ width: pct(month.paidCents) }}>
          {segments.map((c) => {
            const key = costCategoryKey(c.category);
            const label = `${costCategoryLabel(c.category)} ${formatMoney(c.paidCents)}`;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={focus === key}
                aria-label={`${label}. Show it on the chart`}
                title={label}
                onMouseEnter={() => setHover(label)}
                onClick={() => onFocus(key)}
                className={cn('h-full transition-opacity', foldBar && !kept.includes(c.category) ? 'bg-white' : fillOf(c.category), focus && focus !== key && 'opacity-30')}
                style={{ width: `${c.percent}%` }}
              />
            );
          })}
        </div>
        <CheerGlow play={cheer} className="rounded-full" />
        {goalCents ? <div className="pointer-events-none absolute -inset-y-1 w-0.5 rounded bg-foreground" style={{ left: pct(goalCents) }} /> : null}
      </div>
      <GoalStatusLines lines={status} hover={hover} />
      {flow ? (
        <div className="flex gap-2 pt-1">
          <Stat label={flow.incomeLabel} value={formatMoney(flow.income)} hint={flow.incomeHint} />
          <Stat label={flow.leftLabel} value={signedMoney(flow.left)} hint={flow.leftHint} tone={flow.left < 0 ? 'danger' : 'success'} />
        </div>
      ) : null}
    </>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'success' | 'danger' }) {
  return (
    <div className="flex-1 rounded-2xl bg-muted/40 px-3 py-2">
      <p className={LABEL}>{label}</p>
      <p className={cn('text-base font-semibold tabular-nums', tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-destructive' : 'text-foreground')}>{value}</p>
      {hint ? <p className="text-xs tabular-nums text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function MonthChart({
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
  const [hover, setHover] = useState<string | null>(null);
  // Pop (audit pick charts B): at most three colours, named in a legend.
  const { theme } = useTheme();
  const foldTheme = isPopTheme(theme);
  const { bars, heightOf: h, focusLabel, folded } = useMemo(() => monthChart({ months, goalCents, focus, height: CHART_HEIGHT, fold: foldTheme }), [months, goalCents, focus, foldTheme]);
  const foldFill = (k: CostCategory | null | 'rest') => (k === 'rest' ? 'bg-white' : fillOf(k));
  const foldLabel = (k: CostCategory | null | 'rest') => (k === 'rest' ? 'Everything else' : costCategoryLabel(k));
  return (
    <div role="group" aria-label="Costs by month" className="space-y-1">
      <div className="flex min-h-5 items-center justify-between gap-2 text-xs tabular-nums">
        <span className="truncate font-semibold text-foreground">{hover ?? ''}</span>
        {focusLabel ? (
          <button type="button" onClick={onClearFocus} className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground hover:text-foreground">
            {focusLabel} only · Show all
          </button>
        ) : null}
      </div>
      <div className="relative flex items-end gap-1" style={{ height: CHART_HEIGHT }} onMouseLeave={() => setHover(null)}>
        {goalCents && !focus ? <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted-foreground/50" style={{ bottom: h(goalCents) }} /> : null}
        {months.map((m, i) => {
          const on = m.month === picked;
          const bar = bars[i];
          const name = monthShortName(m.month);
          return (
            <button
              key={m.month}
              type="button"
              aria-pressed={on}
              aria-label={`${monthLongName(m.month)}, ${formatMoney(bar.paid + bar.toCome)}`}
              onClick={() => onPick(m.month)}
              onMouseEnter={() => setHover(`${name} · ${formatMoney(bar.paid)}${bar.toCome ? ` paid · ~${formatMoney(bar.toCome)} to come` : ''}`)}
              className={cn('group flex h-full flex-1 flex-col justify-end transition-opacity', on ? 'opacity-100' : 'opacity-45 hover:opacity-80')}
            >
              {bar.toCome > 0 ? (
                <span
                  className={cn('block rounded-t-[4px] border border-b-0 border-dashed', on ? 'border-foreground/70' : 'border-muted-foreground/60')}
                  style={{ height: Math.max(2, h(bar.toCome)) }}
                  onMouseEnter={() => setHover(`${name} · ~${formatMoney(bar.toCome)} still to come`)}
                />
              ) : null}
              <span className={cn('flex flex-col-reverse overflow-hidden', bar.toCome > 0 ? 'rounded-b-[3px]' : 'rounded-[4px]')}>
                {folded
                  ? folded.bars[i].map((seg) => (
                      <span
                        key={seg.category ?? 'none'}
                        data-fold=""
                        className={cn('block', foldFill(seg.category))}
                        style={{ height: Math.max(1, h(seg.cents)) }}
                        onMouseEnter={(e) => {
                          e.stopPropagation();
                          setHover(`${name} · ${foldLabel(seg.category)} ${formatMoney(seg.cents)}`);
                        }}
                      />
                    ))
                  : bar.segments.map((seg) => (
                  <span
                    key={seg.key}
                    className={cn('block', fillOf(seg.category), focus && COST_LINE_SHADES[seg.shade % COST_LINE_SHADES.length], focus && 'border-t border-background/40')}
                    style={{ height: Math.max(1, h(seg.cents)) }}
                    onMouseEnter={(e) => {
                      e.stopPropagation();
                      setHover(`${name} · ${seg.label} ${formatMoney(seg.cents)}`);
                    }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex gap-1">
        {months.map((m) => (
          <span key={m.month} className={cn('flex-1 text-center text-[10px]', m.month === picked ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
            {monthShortName(m.month)}
          </span>
        ))}
      </div>
      {folded && folded.kept.length > 0 ? (
        <div aria-label="Chart legend" className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-foreground">
          {[...folded.kept, 'rest' as const].map((k) => (
            <span key={k ?? 'none'} className="inline-flex items-center gap-1.5">
              <span data-fold="" className={cn('inline-block size-3 rounded-[3px] border-2 border-[var(--pop-ink)]', foldFill(k))} />
              {foldLabel(k)}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function fillOf(category: CostCategory | null): string {
  return category ? CATEGORY_COLOR[category].fill : 'bg-muted-foreground/60';
}

function CategoryRow({
  row,
  divided,
  monthName: name,
  when,
  income,
  wide,
}: {
  row: CostBoardCategory;
  divided: boolean;
  monthName: string;
  when: CostMonth['when'];
  income?: boolean;
  wide?: boolean;
}) {
  const { category: c, open: isOpen, trend } = row;
  const meta = categoryMeta(c, when);
  const { cents, toComeCents } = categoryAmounts(c);
  return (
    <div id={`cost-cat-${c.category ?? 'none'}`} className={cn('scroll-mt-4', divided && 'border-t border-border/60')}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={row.toggle}
        onContextMenu={menuHandler(row.menu)}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-muted/30"
      >
        {c.category ? <CategoryGlyph category={c.category} /> : <span className="size-7 shrink-0 rounded-[9px] border border-dashed border-muted-foreground/60" />}
        <span className="min-w-24 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{costCategoryLabel(c.category)}</span>
          {meta ? <span className="block truncate text-xs tabular-nums text-muted-foreground">{meta}</span> : null}
        </span>
        {trend && wide && trend.series.length > 2 && (
          // Extra, so it gives way first: what does not fit wraps out of sight.
          <span className="hidden h-5 w-48 min-w-0 flex-wrap content-start items-center gap-2 overflow-hidden lg:flex">
            <Spark values={trend.series} />
            {trend.usualCents != null && <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">usual {formatMoney(trend.usualCents)}</span>}
          </span>
        )}
        {trend?.changePercent != null && <ChangeChip percent={trend.changePercent} />}
        <span className="text-right">
          <span className={cn('block text-sm font-semibold tabular-nums', income ? 'text-success' : 'text-foreground')}>
            {income ? '+' : ''}
            {formatMoney(cents)}
          </span>
          {toComeCents > 0 ? <span className="block text-xs tabular-nums text-muted-foreground">~{formatMoney(toComeCents)} to come</span> : null}
        </span>
        {isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
      </button>
      {isOpen ? (
        <div className="pb-1">
          {row.lines.map(({ line: l, ...does }, i) =>
            l.kind === 'usual' ? (
              <div key={l.key} className="pl-14 pr-4">
                <LineBody l={l} divided={i > 0} monthName={name} />
              </div>
            ) : (
              <CostRowShell
                key={l.key}
                label={l.name}
                className="pl-14 pr-4 hover:bg-muted/30"
                onOpen={does.open}
                menu={does.menu}
                onSheet={does.sheet}
                onMove={does.move}
                away={does.away}
                onAway={does.away?.run}
              >
                <LineBody l={l} divided={i > 0} monthName={name} />
                <LineComment l={l} />
              </CostRowShell>
            ),
          )}
          {row.add ? (
            <button type="button" onClick={row.add} className="ml-14 mr-4 flex min-h-11 w-[calc(100%-4.5rem)] items-center gap-2 border-t border-border/60 text-left text-sm text-muted-foreground hover:text-foreground">
              <Plus className="h-3.5 w-3.5" />
              {income ? 'Add income' : 'Add a cost'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** HOUP-894 (badge B): the line's newest comment under it; a click opens its comments. */
function LineComment({ l }: { l: CostMonthLine }) {
  const { currentUserId, memberProfiles } = useDataCache();
  const item = l.item && l.kind !== 'shop' ? { id: l.item.id, groupId: l.item.group_id, title: l.name } : null;
  const line = useRowCommentLine(createClient(), 'cost', item, currentUserId, memberProfiles);
  return line ? (
    <div className="pb-2">
      <CommentLine {...line} />
    </div>
  ) : null;
}


function LineBody({ l, divided, monthName: name }: { l: CostMonthLine; divided: boolean; monthName: string }) {
  const ghost = costLineIsGhost(l);
  const meta = lineMeta(l, name);
  const SourceIcon = l.source ? SOURCE_ICON[l.source] : null;
  const recurring = costLineRepeats(l);
  return (
    <div data-focus-id={l.item?.id} className={cn('flex min-h-[52px] w-full items-center gap-3 py-2 text-left', divided && 'border-t border-border/60')}>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cn('min-w-0 truncate text-sm font-medium', ghost ? 'italic text-muted-foreground' : 'text-foreground')}>{l.name}</span>
          {recurring ? <Repeat aria-label="Recurring" className="h-3 w-3 shrink-0 text-muted-foreground" /> : null}
          {SourceIcon ? <SourceIcon aria-label={l.source ? COST_SOURCE_LABEL[l.source] : undefined} className="h-3 w-3 shrink-0 text-muted-foreground" /> : null}
        </span>
        {meta ? (
          <span className={cn('block truncate text-xs tabular-nums', LINE_META_CLASS[lineMetaTone(l)])}>{meta}</span>
        ) : null}
      </span>
      <span className="text-right">
        <span className={cn('block text-sm tabular-nums', ghost ? 'italic text-muted-foreground' : 'text-foreground')}>
          {costLineAmountLabel(l)}
        </span>
        {l.paidCents > 0 && l.toComeCents > 0 ? <span className="block text-xs tabular-nums text-muted-foreground">~{formatMoney(l.toComeCents)} to come</span> : null}
      </span>
      {l.kind === 'shop' ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : null}
    </div>
  );
}

/** A shop's payments in the month, newest first; a click opens the payment's sheet. */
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
  const { rows, error, openId, setOpenId, apply, madeCost, refresh, open: t } = useShopPayments(upBankApi, line, month, items);
  const now = new Date();

  return (
    <>
      <BottomSheet open={!!line && !openId} onOpenChange={(o) => { if (!o) onClose(); }} overlayClassName="bg-black/40" className={SHEET} handleClassName="sm:hidden" popupProps={{ 'aria-label': line?.name ?? 'Payments' }}>
        <div className="space-y-2 pb-2 pt-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="min-w-0 flex-1 truncate text-lg font-semibold text-foreground">{line?.name}</p>
            <p className="text-lg font-semibold tabular-nums text-foreground">{line ? formatMoney(line.paidCents) : ''}</p>
          </div>
          <p className="text-xs text-muted-foreground">
            {monthLongName(month)} · {line?.count ?? 0} payment{line?.count === 1 ? '' : 's'}
          </p>
          {onMove ? (
            <button type="button" onClick={onMove} className="min-h-10 text-sm font-medium text-primary">
              Move the shop to another category
            </button>
          ) : line?.item ? (
            <button type="button" onClick={() => { const it = line.item!; onClose(); onOpenItem(it); }} className="min-h-10 text-sm font-medium text-primary">
              Change its category
            </button>
          ) : null}
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          {!rows ? (
            <p className="py-2 text-sm text-muted-foreground">Reading payments…</p>
          ) : (
            <div className="rounded-2xl bg-muted/30 px-3">
              {rows.map((r, i) => (
                <button key={r.id} type="button" onClick={() => setOpenId(r.id)} className={cn('flex min-h-12 w-full items-center gap-3 py-2 text-left', i > 0 && 'border-t border-border/60')}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-foreground">{bankDayLabel(r.occurredAt, now)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[r.accountName, r.pending ? 'pending' : null, r.mine ? null : nameOf(r.userId)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className={cn('text-sm tabular-nums', r.amountCents > 0 ? 'text-success' : 'text-foreground')}>
                    {r.amountCents > 0 ? '+' : ''}
                    {formatMoney(Math.abs(r.amountCents))}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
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

function MenuRow({ Icon, label, hint, value, divided, onClick }: { Icon: IconComponent; label: string; hint?: string; value?: string; divided?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn('flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/60', divided && 'border-t border-border/60')}>
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-base text-foreground">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
      {value ? <span className="text-sm tabular-nums text-muted-foreground">{value}</span> : null}
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
}

/** Right-click, or a long press on touch, opens the row's menu instead of the browser's. */
function menuHandler(open: () => void) {
  return (e: MouseEvent) => {
    e.preventDefault();
    open();
  };
}
