'use client';

// The cost sheet's logic, for both apps' sheets: the form, a price that
// changes from a date, and the to-do that reminds before a contract ends.

import { useMemo } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CostCategory, CostItem, PickerOption } from '../../types';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { envRandomUUID } from '../../data/store-environment';
import { costItems$ } from '../../data/stores/cost-items-store';
import { useItemForm } from '../../hooks/use-item-form';
import { useModules } from '../../modules-store';
import { useCostCategoryChoices } from './cost-categories';
import { costFormFrom, costNeedsReminderSync, costRowFromForm, type CostForm } from './cost-form';
import { syncCostReminders } from './cost-reminders';
import { CATEGORY_META } from './costs';

export function useCostForm({
  open,
  item,
  groupId,
  currentUserId = null,
  name,
  category,
  startDate,
  getClient,
  onSave,
  onClose,
}: {
  open: boolean;
  /** Edit this one; omit to add. */
  item?: CostItem;
  groupId: string;
  currentUserId?: string | null;
  /** What a new cost starts with. Ignored when editing. */
  name?: string;
  category?: CostCategory;
  startDate?: string;
  /** The signed-in client, for the reminder; it may throw before sign-in is done. */
  getClient: () => SupabaseClient;
  onSave: (item: CostItem) => void;
  onClose: () => void;
}) {
  const { form, start, set } = useItemForm<CostForm & { priceFrom: string; newPrice: number | null }>(open, () => ({
    ...costFormFrom(item, { name, category, startDate }),
    // A new price from a date on, for a recurring cost (core costPriceOn).
    priceFrom: '',
    newPrice: null,
  }));
  const modules = useModules();
  const categories = useCostCategoryChoices(form.category);
  const categoryOptions = useMemo<PickerOption[]>(() => categories.map((c) => ({ value: c, primary: CATEGORY_META[c].label })), [categories]);
  // The contract group (provider, renewal and discount dates) only makes sense for a recurring cost.
  const recurring = form.cadence !== 'one_off';
  const documents = modules.feature('documents.costs');
  const canSubmit = !!form.name.trim();

  const submit = () => {
    if (!canSubmit) return;
    const live = item && liveRow(costItems$, item);
    const row = ({ priceFrom, newPrice, ...fields }: typeof form) =>
      costRowFromForm(fields, {
        item: live,
        groupId,
        priceChange: { from: priceFrom, dollars: newPrice },
        fresh: { id: envRandomUUID(), createdBy: currentUserId, stamp: null },
      });
    const saved = live ? mergeEdit(live, row(start), row(form), [['cadence', 'end_date', 'discount_end_date']]) : row(form);
    onSave(saved);
    onClose();
    // The reminder in Tasks follows the save and never holds it up: offline it
    // fails, and a later online edit puts it right. It also runs for a cost
    // that had dates before, so a one-off's old reminder goes.
    if (costNeedsReminderSync(saved, item)) {
      void (async () => syncCostReminders(saved, getClient(), item ?? null))().catch(() => {
        // The cost itself is saved on the device either way.
      });
    }
  };

  return {
    form,
    set,
    categoryOptions,
    recurring,
    /** Attachments need Documents and Costs. */
    documents,
    /** The reminder is made either way; only a household with Tasks is told where it lands. */
    reminderInTasks: modules.feature('tasks.from-cost'),
    /** Provider, contract start and end, discount end, attachments. */
    detailsCount: (recurring ? 4 : 0) + (documents ? 1 : 0),
    canSubmit,
    submit,
  };
}
