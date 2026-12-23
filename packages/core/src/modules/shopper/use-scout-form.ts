'use client';

// The Scout brief's logic, for both apps' sheets: what someone is after, a
// budget, when and where, and starting the search.

import { useState } from 'react';
import { currencySymbol } from '../../currency';
import { envRandomUUID } from '../../data/store-environment';
import { addDaysISO, todayISO } from '../../date-utils';
import { errorText } from '../../error-text';
import { useItemForm } from '../../hooks/use-item-form';
import { parsePriceInput } from '../../money-format';
import { ShopperApiError, type createShopperApi } from './shopper-api';
import type { ScoutNeedBy } from './shopper-parts';
import { isAiBlockedCode, SCOUT_NEED_BY_OPTIONS, type ScoutPrefill, type ScoutWhere } from './shopper-scout';

export function useScoutForm({
  open,
  currency,
  prefill,
  startScout,
  onStarted,
}: {
  open: boolean;
  currency: string;
  /** A brief handed over from another section (a Setup item). */
  prefill?: ScoutPrefill | null;
  /** The app's shopper API. */
  startScout: ReturnType<typeof createShopperApi>['startScout'];
  /** The search runs: close the sheet and show it. */
  onStarted: (searchId: string) => void;
}) {
  const { form, set, update } = useItemForm(open, () => ({
    text: prefill?.text ?? '',
    from: '',
    upTo: prefill?.upTo ?? '',
    needBy: 'none' as ScoutNeedBy,
    where: ['nearby', 'online'] as ScoutWhere[],
    hiddenFrom: [] as string[],
  }));
  const [saving, setSaving] = useState(false);
  /** Why it could not start; `needsKey`: the household has to add an AI key first. */
  const [error, setError] = useState<{ message: string; needsKey: boolean } | null>(null);
  const canSubmit = form.text.trim().length >= 3;

  const submit = async () => {
    if (!canSubmit || saving) return;
    setSaving(true);
    setError(null);
    const days = SCOUT_NEED_BY_OPTIONS.find((o) => o.value === form.needBy)?.days ?? null;
    const id = envRandomUUID();
    try {
      await startScout(
        id,
        {
          text: form.text.trim(),
          budget_min_cents: parsePriceInput(form.from),
          budget_max_cents: parsePriceInput(form.upTo),
          need_by: days == null ? null : addDaysISO(todayISO(), days),
          where: form.where,
        },
        form.hiddenFrom,
      );
      onStarted(id);
    } catch (err) {
      setError({ message: errorText(err, 'Could not start Scout.'), needsKey: err instanceof ShopperApiError && isAiBlockedCode(err.code) });
    } finally {
      setSaving(false);
    }
  };

  return {
    form,
    set,
    symbol: currencySymbol(currency),
    /** Nearby, online or both: one always stays on. */
    toggleWhere: (place: ScoutWhere) =>
      update((f) => {
        if (!f.where.includes(place)) return { ...f, where: [...f.where, place] };
        return f.where.length > 1 ? { ...f, where: f.where.filter((w) => w !== place) } : f;
      }),
    saving,
    error,
    canSubmit,
    submit: () => void submit(),
  };
}
