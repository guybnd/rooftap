'use client';

// The Up Bank state behind Costs, shared by both apps' screens: the Money
// view's transaction list, the transaction sheet, a shop's payments sheet and
// the cost editor's "Paid from your bank" section. Each app passes its own
// createUpBankApi client and keeps its own rendering.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appToast } from '../../app-toast';
import { errorText } from '../../error-text';
import { feel } from '../../feel';
import { useToday } from '../../hooks/use-today';
import { useModules } from '../../modules-store';
import { formatMoney } from '../../money-format';
import type { CostCategory, CostItem } from '../../types';
import { CATEGORY_META } from './costs';
import { useCostCategoryChoices } from './cost-categories';
import { costItemsToOptions } from './cost-items';
import { bankRowMeta } from './cost-month-view';
import type { CategoryPick, CostRowSheetState } from './cost-parts';
import { costPaymentMenu, likelyCostCategories } from './cost-row-actions';
import { paymentOnShopRow, type CostMonthLine } from './cost-month';
import { paymentCategory, paymentCategoryLabel, paymentGoes, shopCategories, type PaymentDirection, type PaymentForCategory } from './month-spending';
import { useUpOverview } from './up-overview';
import {
  bankLineAmount,
  bankMatchParts,
  filterBankTransactions,
  groupByDay,
  moneyIn,
  type BankPayee,
  type BankTransactionPatch,
  type BankTransactionView,
  type CostBankDetail,
  type MakeCostPreview,
  type SpendingTransaction,
  type UpBankApi,
} from './up-bank';

/** "+$20" for money in, "$20" for money out. */
export const signedAmount = (cents: number) => `${cents > 0 ? '+' : ''}${formatMoney(Math.abs(cents))}`;

/** A payment someone may file elsewhere: their own money out, on a server that can. */
const canMovePayment = (t: Pick<BankTransactionView, 'mine' | 'amountCents' | 'isTransfer'>, quickMove: boolean) => t.mine && quickMove && t.amountCents < 0 && !t.isTransfer;

/** The Assistant ask behind Costs' "Summarise this month". */
export function costsSummaryAsk(month: string): string {
  return `Summarise our costs for ${month}: what we spent against the goal, the biggest categories, how it compares with the month before, and anything worth a look.`;
}

/** Each payment's category (paymentCategory), knowing where the shop's other payments are filed: the one the month's rows use. */
export function usePaymentCategory(items: readonly CostItem[]): (t: PaymentForCategory) => CostCategory | null {
  const ledger = useUpOverview().data?.ledger;
  return useMemo(() => {
    const itemById = new Map(items.map((i) => [i.id, i]));
    const shops = shopCategories(ledger ?? [], itemById);
    return (t: PaymentForCategory) => paymentCategory(t, itemById, shops);
  }, [items, ledger]);
}

/**
 * Move one payment, or with `wholeShop` every payment at its shop, to a
 * category. Resolves to the line the app's toast shows.
 */
export async function moveBankPayment(
  api: Pick<UpBankApi, 'changeShop' | 'updateTransaction'>,
  t: Pick<SpendingTransaction, 'id' | 'description'>,
  to: CostCategory,
  wholeShop: boolean
): Promise<string> {
  if (wholeShop) await api.changeShop({ vendor: t.description, category: to });
  else await api.updateTransaction(t.id, { costCategory: to });
  return `Moved ${wholeShop ? t.description : 'the payment'} to ${CATEGORY_META[to].label}`;
}

/** The Money view: a month of transactions, its filters, and the changes made from the list. */
export function useMoneyTransactions(api: UpBankApi, items: CostItem[], nameOf: (userId: string) => string) {
  const { status, data, reload, month, scope } = useUpOverview();
  const [showHidden, setShowHidden] = useState(false);
  const [rows, setRows] = useState<BankTransactionView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [direction, setDirection] = useState<PaymentDirection>('all');
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const categoryOf = usePaymentCategory(items);

  const load = useCallback(async () => {
    try {
      const page = await api.transactions({ month, scope: scope ?? undefined, hidden: showHidden });
      setRows(page.transactions);
      setError(null);
    } catch (err) {
      setError(errorText(err, "Couldn't read your transactions."));
    }
  }, [api, month, scope, showHidden]);

  useEffect(() => {
    setRows(null);
    void load();
  }, [load, status?.connection?.lastSyncedAt]);
  useEffect(() => setCategory(null), [month, scope]);

  const apply = async (id: string, patch: BankTransactionPatch) => {
    try {
      const saved = await api.updateTransaction(id, patch);
      setRows((cur) => (cur ?? []).map((r) => (r.id === id ? saved : r)).filter((r) => r.hidden === showHidden));
      reload();
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    }
  };

  // Swipe right or "Move to": this payment alone, or its whole shop with the switch.
  const moveTo = async (t: BankTransactionView, c: CostCategory, wholeShop: boolean) => {
    if (!wholeShop) return apply(t.id, { costCategory: c });
    try {
      await api.changeShop({ vendor: t.description, category: c });
      reload();
      await load();
      appToast.message(`Moved ${t.description} to ${CATEGORY_META[c].label}`);
    } catch (err) {
      setError(errorText(err, "Couldn't move the shop."));
    }
  };

  /** A payment made into a cost line: show it linked. */
  const madeCost = (saved: BankTransactionView) => {
    setRows((cur) => (cur ?? []).map((r) => (r.id === saved.id ? saved : r)));
    reload();
  };

  // A payment's row: tap opens it, a hold or a right-click its menu, a swipe moves or hides it.
  const quickMove = useModules().server('costs.quick-move');
  const choices = useCostCategoryChoices();
  const [rowSheet, setRowSheet] = useState<CostRowSheetState | null>(null);
  const [pick, setPick] = useState<CategoryPick | null>(null);
  const paymentRow = (t: BankTransactionView) => {
    const current = categoryOf(t);
    const line = t.costItemId ? itemById.get(t.costItemId) ?? null : null;
    const meta = bankRowMeta(t, line, paymentCategoryLabel(t, current), t.mine ? null : nameOf(t.userId));
    const toggleHidden = t.mine ? () => void apply(t.id, { hidden: !t.hidden }) : undefined;
    const menu = () =>
      costPaymentMenu({ t, category: current, choices, quickMove, onMove: (c) => void moveTo(t, c, false), onOpen: () => setOpenId(t.id), onHide: toggleHidden ?? null });
    return {
      meta,
      open: () => setOpenId(t.id),
      menu,
      /** A hold: the same menu as a sheet. */
      sheet: () => {
        feel('commit');
        setRowSheet({ category: current, amount: signedAmount(t.amountCents), meta, menu: menu() });
      },
      /** Swipe left. Missing on someone else's payment. */
      toggleHidden,
      /** Swipe right. Missing when the payment cannot move. */
      move: canMovePayment(t, quickMove)
        ? () => {
            feel('select');
            setPick({
              title: `Move ${t.description}`,
              current,
              likely: likelyCostCategories({ sourceCategory: t.category }, current, null, choices),
              scope: { label: `Every payment at ${t.description}`, hint: 'Off moves this payment only' },
              onPick: (c, whole) => void moveTo(t, c, whole),
            });
          }
        : undefined,
    };
  };

  const accounts = data?.accounts ?? [];
  const open = rows?.find((r) => r.id === openId) ?? null;
  const shown = useMemo(() => (rows ? filterBankTransactions(rows, { query, category }).filter((r) => paymentGoes(r, direction)) : null), [rows, query, category, direction]);
  // Household only: what came into the joint accounts this month.
  const income =
    scope === 'household' && rows && !showHidden
      ? moneyIn(rows, accounts.filter((a) => a.joint).map((a) => a.name))
      : null;

  // The day headings, worked out when the list or the day changes, not on every render.
  const today = useToday();
  const days = useMemo(() => (shown ? groupByDay(shown) : []), [shown, today]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    quickMove,
    choices,
    paymentRow,
    rowSheet,
    closeRowSheet: () => setRowSheet(null),
    pick,
    closePick: () => setPick(null),
    /** The list under its day headings. */
    days,
    rows,
    error,
    showHidden,
    setShowHidden,
    openId,
    setOpenId,
    query,
    setQuery,
    category,
    setCategory,
    direction,
    setDirection,
    itemById,
    categoryOf,
    load,
    apply,
    moveTo,
    madeCost,
    accounts,
    /** Everyday plus savers across the accounts the viewer may see. */
    total: (data?.everydayCents ?? 0) + (data?.saversCents ?? 0),
    open,
    shown,
    income,
  };
}

/** What a payment's row in the list says and does. */
export type MoneyPaymentRow = ReturnType<ReturnType<typeof useMoneyTransactions>['paymentRow']>;

/** One transaction's sheet: its note, its category, "always link" for its payee, and "Make it a cost". */
export function useTransactionSheet(
  api: UpBankApi,
  opts: {
    t: BankTransactionView | null;
    items: CostItem[];
    quickMove: boolean;
    onPatch: (patch: BankTransactionPatch) => void;
    onMadeCost: (saved: BankTransactionView) => void;
    /** A whole shop moved: read the payments again. */
    onShopMoved?: () => void;
  }
) {
  const { t, items } = opts;
  const { data, reload } = useUpOverview();
  const categoryOf = usePaymentCategory(items);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState<MakeCostPreview | null>(null);
  const [costName, setCostName] = useState('');
  const [linkPayee, setLinkPayee] = useState(true);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [wholeShop, setWholeShop] = useState(false);
  useEffect(() => {
    setNote(null);
    setMaking(null);
    setSheetError(null);
    setMoving(false);
    setWholeShop(false);
  }, [t?.id]);
  const canMove = !!t && canMovePayment(t, opts.quickMove);

  // One payment moves on its own; with the switch on, its whole shop does.
  const moveTo = async (c: CostCategory) => {
    if (!t) return;
    feel('tick');
    setMoving(false);
    if (!wholeShop) {
      opts.onPatch({ costCategory: c });
      return;
    }
    try {
      await api.changeShop({ vendor: t.description, category: c });
      reload();
      opts.onShopMoved?.();
      appToast.message(`Moved ${t.description} to ${CATEGORY_META[c].label}`);
    } catch (err) {
      setSheetError(errorText(err, "Couldn't move the shop."));
    }
  };

  const startMaking = async () => {
    if (!t) return;
    setBusy(true);
    setSheetError(null);
    try {
      const plan = await api.costPreview(t.id);
      setMaking(plan);
      setCostName(plan.name);
      setLinkPayee(plan.seen > 1);
    } catch (err) {
      setSheetError(errorText(err, "Couldn't read that payment."));
    } finally {
      setBusy(false);
    }
  };
  const saveCost = async () => {
    if (!t || !making) return;
    setBusy(true);
    setSheetError(null);
    try {
      const made = await api.makeCost(t.id, { name: costName.trim() || making.name, linkPayee });
      setMaking(null);
      opts.onMadeCost(made.transaction);
    } catch (err) {
      setSheetError(errorText(err, "Couldn't make the cost."));
    } finally {
      setBusy(false);
    }
  };

  const line = t?.costItemId ? items.find((i) => i.id === t.costItemId) ?? null : null;
  const category = t ? categoryOf(t) : null;
  const rule = line ? data?.links?.find((l) => l.costItemId === line.id) ?? null : null;
  const always = !!rule && !!t && bankMatchParts(rule.match).some((m) => m.toUpperCase() === t.description.toUpperCase());
  const options = useMemo(() => costItemsToOptions(items.filter((i) => !i.deleted)), [items]);

  const setAlways = async (on: boolean) => {
    if (!t || !line) return;
    setBusy(true);
    try {
      if (on) await api.setCostLink(line.id, { match: t.description, keepAmount: rule?.keepAmount ?? false });
      else await api.removeCostLink(line.id);
      reload();
    } finally {
      setBusy(false);
    }
  };

  return {
    note,
    setNote,
    busy,
    making,
    setMaking,
    costName,
    setCostName,
    linkPayee,
    setLinkPayee,
    sheetError,
    moving,
    setMoving,
    wholeShop,
    setWholeShop,
    canMove,
    moveTo,
    startMaking,
    saveCost,
    line,
    category,
    rule,
    always,
    options,
    /** What the payment cost, as a positive amount. */
    paid: t ? -t.amountCents : 0,
    setAlways,
  };
}

/** The payments a shop row adds up, for the sheet the row opens. */
export function useShopPayments(
  api: UpBankApi,
  line: Pick<CostMonthLine, 'vendor' | 'name' | 'category'> | null,
  /** YYYY-MM. */
  month: string,
  items: readonly CostItem[]
) {
  const { scope, reload, data } = useUpOverview();
  // Read when the payments arrive: a cost that syncs while the sheet is open must not read them again.
  const filing = useRef({ items, ledger: data?.ledger });
  filing.current = { items, ledger: data?.ledger };
  const [rows, setRows] = useState<BankTransactionView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!line) return;
    setRows(null);
    setError(null);
    let live = true;
    api
      .transactions({ month: `${month}-01`, scope: scope ?? undefined })
      .then((page) => {
        if (!live) return;
        const itemById = new Map(filing.current.items.map((i) => [i.id, i]));
        const shops = shopCategories(filing.current.ledger ?? [], itemById);
        setRows(page.transactions.filter((t) => paymentOnShopRow(line, t, itemById, shops)));
      })
      .catch((err) => live && setError(errorText(err, "Couldn't read the payments.")));
    return () => {
      live = false;
    };
  }, [api, line, month, scope, nonce]);

  const apply = async (id: string, patch: BankTransactionPatch) => {
    try {
      const saved = await api.updateTransaction(id, patch);
      setRows((cur) => (cur ?? []).map((r) => (r.id === id ? saved : r)));
      reload();
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    }
  };

  return {
    rows,
    error,
    openId,
    setOpenId,
    apply,
    /** A payment made into a cost line: show it linked. */
    madeCost: (saved: BankTransactionView) => {
      setRows((cur) => (cur ?? []).map((r) => (r.id === saved.id ? saved : r)));
      reload();
    },
    /** Read the payments again (after the whole shop moved). */
    refresh: () => setNonce((n) => n + 1),
    open: rows?.find((r) => r.id === openId) ?? null,
  };
}

/** The cost editor's "Paid from your bank" section: the line's link rule and latest payments. */
export function usePaidFromUp(
  api: UpBankApi,
  opts: {
    show: boolean;
    costItemId: string;
    amountCents: number;
    /** Whether the line is an estimate: it keeps in step with the average of its latest three payments. */
    estimate: boolean;
    onAmount: (cents: number) => void;
    onMerged?: () => void;
  }
) {
  const { show, costItemId } = opts;
  const { reload } = useUpOverview();
  const [detail, setDetail] = useState<CostBankDetail | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!show) return;
    let live = true;
    api
      .costLink(costItemId)
      .then((d) => {
        if (live) setDetail(d);
      })
      .catch((err: unknown) => {
        if (live) setError(errorText(err, "Couldn't read your bank payments."));
      });
    return () => {
      live = false;
    };
  }, [api, show, costItemId]);

  // Turning Estimate on or off in the editor changes what a kept-in-step
  // line should carry (the latest payment, or the average of three).
  useEffect(() => {
    if (!detail?.rule?.keepAmount) return;
    const settled = detail.payments.filter((p) => !p.pending).map((p) => p.amountCents);
    const next = bankLineAmount(settled, opts.estimate);
    if (next != null && next !== opts.amountCents) opts.onAmount(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.estimate, detail]);

  const change = async (run: () => Promise<CostBankDetail>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await run();
      setDetail(next);
      if (next.rule?.keepAmount && next.amountCents != null && next.amountCents !== opts.amountCents) opts.onAmount(next.amountCents);
      setPicking(false);
      reload();
    } catch (err) {
      setError(errorText(err, "Couldn't save the link."));
    } finally {
      setBusy(false);
    }
  };

  const merge = async (into: CostItem) => {
    setBusy(true);
    setError(null);
    try {
      await api.mergeCostLine(costItemId, into.id);
      reload();
      opts.onMerged?.();
    } catch (err) {
      setError(errorText(err, "Couldn't merge the lines."));
      setBusy(false);
    }
  };

  return { detail, picking, setPicking, busy, error, change, merge, rule: detail?.rule ?? null };
}

/** The cost editor's payee search: the person's bank payees for a category, narrowed as they type. Null while it looks. */
export function usePayeeSearch(api: Pick<UpBankApi, 'payees'>, category: CostCategory) {
  const [query, setQuery] = useState('');
  const [payees, setPayees] = useState<BankPayee[] | null>(null);
  const typed = query.trim();
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      api
        .payees({ category, query: typed })
        .then((found) => live && setPayees(found))
        .catch(() => live && setPayees([]));
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, category, typed]);
  return {
    query,
    setQuery,
    typed,
    payees,
    /** What they typed is worth using as it is: long enough, and not a payee in the list. */
    offerTyped: typed.length >= 2 && !payees?.some((p) => p.match.toLowerCase() === typed.toLowerCase()),
  };
}
