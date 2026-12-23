'use client';

// The Costs overview's behaviour on web and phone: what a tap, a hold and a
// swipe on a category, a cost line or a payment do, and the sheets they open.
// Each app keeps its layout and draws what this returns.

import { useCallback, useMemo, useRef, useState } from 'react';
import { appToast } from '../../app-toast';
import { openCommentsSheet } from '../../comments-sheet';
import type { RowComments } from '../../data/use-row-comments';
import { errorText } from '../../error-text';
import { feel } from '../../feel';
import { afterSheetLeaves } from '../../hooks/use-sheet-value';
import { formatMoney } from '../../money-format';
import { useModules } from '../../modules-store';
import type { RowMenu } from '../../row-actions';
import type { CostCategory } from '../../types';
import { undoToast } from '../../undo-toast';
import { useHelperOn } from '../../use-helper-on';
import { askAssistant } from '../../assistant-door';
import { useCostCategoryChoices } from './cost-categories';
import { categoryTrends, costKpis, type CategoryTrend } from './cost-dashboard';
import { costCategoryLabel, costLineItemIds, type CostMonthCategory, type CostMonthLine } from './cost-month';
import { categoryAmounts, costCategoryKey, costLineAmountLabel, foldBarCategories, lineMeta, monthBar } from './cost-month-view';
import type { CategoryPick, CostRowSheetState } from './cost-parts';
import {
  canHideCostLine,
  costCategoryMenu,
  costLineCategory,
  costMoveKind,
  costRowMenu,
  hideShopMonthWithUndo,
  likelyCostCategories,
  moveCostLineWithUndo,
} from './cost-row-actions';
import { useUnderGoalCheer } from './under-goal-cheer';
import type { SpendingTransaction, UpBankApi } from './up-bank';
import { useUpOverview, type UpViewScope } from './up-overview';
import { useCostsOverview } from './use-costs-overview';
import type { CostsPage } from './use-costs-page';
import { costsSummaryAsk, moveBankPayment, usePaymentCategory } from './use-money-view';

const UNDO_MS = { ms: 5000 };

export interface CostsBoardInput {
  page: Pick<CostsPage, 'items' | 'goalCents' | 'openItem' | 'addCost' | 'archive' | 'canArchive' | 'patchItem' | 'canSummarise'>;
  /** The cost line a link opened the page on. */
  focusId: string | null | undefined;
  /** The app's bank client. */
  api: UpBankApi;
  /** Opens a page of the app. */
  go: (href: string) => void;
  /** "All payments" in More. Null when no payments come in. */
  onOpenPayments: (() => void) | null;
  /** Costs settings, the last row of More. Null when there is nothing to set. */
  onOpenSettings: { label: string; open: () => void } | null;
}

/** What a swipe left on a line does. */
export interface CostLineAway {
  kind: 'hide' | 'archive';
  label: string;
  run: () => void;
}

/** A line of a category and everything a person can do with it. */
export interface CostBoardLine {
  line: CostMonthLine;
  open: () => void;
  /** Its menu, built when it opens. */
  menu: () => RowMenu;
  /** A hold: the same menu as a sheet. */
  sheet: () => void;
  /** Swipe right: pick a category. Missing when the line cannot move. */
  move: (() => void) | undefined;
  away: CostLineAway | null;
}

/** A category of the month, or the month's income, with its lines. */
export interface CostBoardCategory {
  /** The category, 'none', or 'income'. */
  id: string;
  category: CostMonthCategory;
  open: boolean;
  toggle: () => void;
  menu: () => void;
  /** Adds a cost here. Missing where a line has no category yet. */
  add: (() => void) | undefined;
  lines: CostBoardLine[];
  trend: CategoryTrend | undefined;
}

export function useCostsBoard(input: CostsBoardInput) {
  const { api, onOpenPayments, onOpenSettings } = input;
  const { items, goalCents, openItem, addCost, archive, canArchive } = input.page;
  const { scope, setScope, data, ready, connected, reload } = useUpOverview();
  const overview = useCostsOverview(items, input.focusId ?? null);
  const { months, month, name, setPicked, open, toggle, focus, setFocus, toggleFocus } = overview;
  const [shop, setShop] = useState<CostMonthLine | null>(null);
  const [rowSheet, setRowSheet] = useState<CostRowSheetState | null>(null);
  const [pick, setPick] = useState<CategoryPick | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [panelsOpen, setPanelsOpen] = useState(false);
  const quickMove = useModules().server('costs.quick-move');
  const choices = useCostCategoryChoices();
  // The Money helper's row in More: its brief loads only while More is open.
  const helperOn = useHelperOn('costs');
  // A finished month under its goal cheers once per device (Hearth 8), and only
  // with the bank's payments in: the lines alone can look under the goal and use it up.
  const cheer = useUnderGoalCheer(month, ready ? goalCents : null);

  // HOUP-894: every cost line's newest comment, in one load for the month. The
  // app's RowCommentsProvider owns it, so its answer redraws only those lines (HOUP-967).
  const commentIds = useMemo(() => costLineItemIds(month), [month]);
  const comments = useRef<RowComments>(null);

  const kpis = useMemo(() => costKpis({ months, month, items, goalCents }), [months, month, items, goalCents]);
  const trends = useMemo(() => categoryTrends(months, month), [months, month]);
  // Pop: the two categories the chart names. The month's bar uses the same three colours.
  const keptCategories = useMemo(() => foldBarCategories(months.map((m) => monthBar(m, null, new Map()))).kept, [months]);

  const ask = (question: string) => askAssistant(input.go, { ask: question });
  const deps = { patchItem: input.page.patchItem, api, reload };

  /** A move says where the row went, with Undo back to where it was. */
  const move = (l: CostMonthLine, inCategory: CostCategory | null, to: CostCategory) => {
    moveCostLineWithUndo(l, inCategory, to, quickMove, deps)
      .then(({ message, undo }) => {
        feel('success');
        if (undo) undoToast(message, () => void undo().catch(() => appToast.error("Couldn't move it back.")), UNDO_MS);
        else appToast.message(message, { duration: UNDO_MS.ms });
      })
      .catch((err) => appToast.error(errorText(err, "Couldn't move it.")));
  };
  const hide = (l: CostMonthLine) => {
    feel('remove');
    hideShopMonthWithUndo(l, month.month, name, deps)
      .then((done) => {
        if (done) undoToast(done.message, () => void done.undo?.().catch(() => appToast.error("Couldn't bring it back.")), UNDO_MS);
      })
      .catch((err) => appToast.error(errorText(err, "Couldn't hide it.")));
  };
  const pickFor = (l: CostMonthLine, category: CostCategory | null) => {
    const current = costLineCategory(l, category);
    feel('select');
    setPick({ title: `Move ${l.name}`, current, likely: likelyCostCategories(l, current, month, choices), onPick: (to) => move(l, category, to) });
  };

  // The glance card: a payment moves alone, or with its whole shop.
  const categoryOf = usePaymentCategory(items);
  const pickPayment = (t: SpendingTransaction) => {
    const current = categoryOf(t);
    feel('commit');
    setPick({
      title: `Move ${t.description}`,
      current,
      likely: likelyCostCategories({ sourceCategory: t.category }, current, month, choices),
      scope: { label: `Every payment at ${t.description}`, hint: 'Off moves this payment only' },
      onPick: (to, whole) => {
        moveBankPayment(api, t, to, whole)
          .then((message) => {
            feel('success');
            reload();
            appToast.message(message);
          })
          .catch((err) => appToast.error(errorText(err, "Couldn't move it.")));
      },
    });
  };

  const openLine = (l: CostMonthLine) => {
    if (l.kind === 'shop') setShop(l);
    else if (l.item) openItem(l.item);
  };
  const awayOf = (l: CostMonthLine): CostLineAway | null => {
    if (canHideCostLine(l, quickMove)) return { kind: 'hide', label: 'Hide', run: () => hide(l) };
    const item = l.kind === 'shop' ? null : l.item;
    if (!canArchive || !item) return null;
    return { kind: 'archive', label: item.archived ? 'Bring back' : 'Archive', run: () => archive(item, !item.archived) };
  };
  const boardLine = (l: CostMonthLine, category: CostCategory | null): CostBoardLine => {
    const menu = () =>
      costRowMenu({
        line: l,
        category,
        choices,
        monthName: name,
        quickMove,
        onMove: (to) => move(l, category, to),
        onPayments: l.kind === 'shop' && l.vendor ? () => setShop(l) : null,
        onEdit: openItem,
        onAsk: ask,
        onArchive: canArchive ? archive : null,
        onHide: canHideCostLine(l, quickMove) ? () => hide(l) : null,
        // Once the menu sheet has gone, so two sheets never overlap.
        onComments: (item) => afterSheetLeaves(() => openCommentsSheet({ kind: 'cost', entityId: item.id, title: item.name, onChanged: () => comments.current?.refresh() })),
        commentCount: l.item ? (comments.current?.counts[l.item.id] ?? 0) : 0,
      });
    return {
      line: l,
      open: () => openLine(l),
      menu,
      sheet: () => {
        const current = costLineCategory(l, category);
        feel('commit');
        setRowSheet({ category: current, amount: costLineAmountLabel(l), meta: [costCategoryLabel(current), lineMeta(l, name)].filter(Boolean).join(' · '), menu: menu() });
      },
      move: costMoveKind(l, quickMove) ? () => pickFor(l, category) : undefined,
      away: awayOf(l),
    };
  };
  const boardCategory = (id: string, c: CostMonthCategory, add: (() => void) | undefined): CostBoardCategory => {
    const isOpen = open.has(id) || (!!focus && id !== 'income');
    return {
      id,
      category: c,
      open: isOpen,
      toggle: () => toggle(id),
      menu: () => {
        feel('commit');
        setRowSheet({ category: c.category, amount: formatMoney(categoryAmounts(c).cents), meta: name, menu: costCategoryMenu({ category: c.category, monthName: name, onAsk: ask, onAdd: addCost }) });
      },
      add,
      lines: isOpen ? c.lines.map((l) => boardLine(l, c.category)) : [],
      trend: id === 'income' ? undefined : trends.get(costCategoryKey(c.category)),
    };
  };

  // Stable, so the chart draws again only when its months or its pick change.
  const pickMonth = useCallback(
    (key: string) => {
      feel('select');
      setPicked(key);
    },
    [setPicked],
  );
  const clearFocus = useCallback(() => setFocus(null), [setFocus]);

  /** A row of More: the sheet closes, then the row does its thing. */
  const fromMore = (run: () => void) => () => {
    setMoreOpen(false);
    run();
  };

  return {
    ready,
    connected,
    scope,
    pickScope: (next: UpViewScope) => {
      if (next !== scope) feel('select');
      setScope(next);
    },
    months,
    month,
    name,
    pickMonth,
    /** The category the chart shows alone, or null. */
    focus,
    pickFocus: (key: string) => {
      feel('select');
      toggleFocus(key);
    },
    clearFocus,
    /** An insight's "Show the category": this month, with it open. Returns the row's id. */
    openCategory: overview.openCategory,
    keptCategories,
    kpis,
    cheer,
    choices,
    comments,
    commentIds,
    /** The month's categories, or the one the chart shows alone. */
    categories: month.categories
      .filter((c) => !focus || costCategoryKey(c.category) === focus)
      .map((c) => boardCategory(c.category ?? 'none', c, c.category ? () => addCost(c.category as CostCategory) : undefined)),
    income: month.income ? boardCategory('income', month.income, () => addCost('income')) : null,
    emptyText: data || items.length ? `Nothing in ${name} yet.` : 'No costs yet. Add your rent, bills and shopping, or connect a bank in Settings.',
    /** Moves a payment of the glance card. Null on a server that cannot. */
    movePayment: quickMove ? pickPayment : null,
    /** The payments to sort: this month only, on a server that can move them. */
    toSort:
      quickMove && month.when === 'current'
        ? {
            sort: (l: CostMonthLine, to: CostCategory) => move(l, null, to),
            other: (l: CostMonthLine, then: () => void) => {
              feel('select');
              setPick({
                title: `Where does ${l.name} go?`,
                current: null,
                likely: likelyCostCategories(l, null, month, choices),
                onPick: (to) => {
                  then();
                  move(l, null, to);
                },
              });
            },
          }
        : null,
    shopSheet: {
      line: shop,
      close: () => setShop(null),
      /** Moves the whole shop to another category. Null when it cannot move. */
      move:
        shop && costMoveKind(shop, quickMove)
          ? () => {
              const c = month.categories.find((x) => x.lines.some((y) => y.key === shop.key)) ?? month.income;
              setShop(null);
              if (c) setTimeout(() => pickFor(shop, c.category), 0);
            }
          : null,
    },
    rowSheet: { state: rowSheet, close: () => setRowSheet(null) },
    pickSheet: { pick, close: () => setPick(null) },
    panelsSheet: { open: panelsOpen, setOpen: setPanelsOpen },
    /** The page's More sheet. A row that is null does not show. */
    more: {
      open: moreOpen,
      show: () => setMoreOpen(true),
      setOpen: setMoreOpen,
      addIncome: canArchive && !month.income ? fromMore(() => addCost('income')) : null,
      payments: onOpenPayments ? fromMore(onOpenPayments) : null,
      summarise: input.page.canSummarise ? { label: `Summarise ${name}`, run: fromMore(() => ask(costsSummaryAsk(name))) } : null,
      helper: helperOn,
      ask: fromMore(() => ask(`Help me make sense of my costs in ${name}.`)),
      panels: fromMore(() => setPanelsOpen(true)),
      settings: onOpenSettings ? { label: onOpenSettings.label, run: fromMore(onOpenSettings.open) } : null,
    },
  };
}
