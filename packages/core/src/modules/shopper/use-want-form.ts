'use client';

// The Shopper item sheet's logic, for both apps' sheets.

import { currencySymbol } from '../../currency';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { envRandomUUID } from '../../data/store-environment';
import { shopperWants$ } from '../../data/stores/shopper-stores';
import { useItemForm } from '../../hooks/use-item-form';
import type { MemberProfiles } from '../../household-people';
import { parsePriceInput } from '../../money-format';
import { keptFromLabel } from '../occasions/occasions';
import { SHOPPER_WANT_STATUSES, buildShopperWant, type ShopperWant, type ShopperWantStatus } from './shopper';
import { WANT_STATUS_LABEL, wantPriceText } from './shopper-parts';

export function useWantForm({
  open,
  want,
  groupId,
  currency,
  memberProfiles,
  onSave,
  onClose,
}: {
  open: boolean;
  /** Edit this one; omit to add. */
  want?: ShopperWant;
  groupId: string;
  currency: string;
  memberProfiles: MemberProfiles;
  onSave: (want: ShopperWant, isNew: boolean) => void;
  onClose: () => void;
}) {
  const { form, start, set } = useItemForm(open, () => ({
    title: want?.title ?? '',
    query: want?.query ?? '',
    target: wantPriceText(want?.target_cents ?? null),
    budget: wantPriceText(want?.budget_cents ?? null),
    needBy: want?.need_by ?? '',
    notes: want?.notes ?? '',
    status: (want?.status ?? 'watching') as ShopperWantStatus,
    hiddenFrom: [] as string[],
  }));
  const canSubmit = !!form.title.trim();

  const submit = () => {
    if (!canSubmit) return;
    const { status } = form;
    const fieldsOf = (f: typeof form) => ({
      title: f.title.trim(),
      query: f.query.trim() || null,
      target_cents: parsePriceInput(f.target),
      budget_cents: parsePriceInput(f.budget),
      need_by: f.needBy || null,
      notes: f.notes.trim() || null,
    });
    const fields = fieldsOf(form);
    if (want) {
      const live = liveRow(shopperWants$, want);
      const moved =
        status !== start.status && status !== live.status ? { status, bought_at: status === 'bought' ? new Date().toISOString() : null } : {};
      onSave({ ...mergeEdit(live, { ...live, ...fieldsOf(start) }, { ...live, ...fields }), ...moved }, false);
    } else {
      onSave(
        buildShopperWant({
          id: envRandomUUID(),
          groupId,
          title: fields.title,
          query: fields.query,
          targetCents: fields.target_cents,
          budgetCents: fields.budget_cents,
          needBy: fields.need_by,
          notes: fields.notes,
          status: status === 'bought' ? 'watching' : status,
          hiddenFrom: form.hiddenFrom,
          createdBy: null,
        }),
        true,
      );
    }
    onClose();
  };

  return {
    form,
    set,
    symbol: currencySymbol(currency),
    /** Who an existing watch is kept from. It is set when it's made: hiding it later would leave a copy on their device. */
    kept: want ? keptFromLabel(want.hidden_from, memberProfiles) : null,
    /** A new one can't be bought already. */
    statusOptions: SHOPPER_WANT_STATUSES.filter((s) => want || s !== 'bought').map((s) => ({ value: s, label: WANT_STATUS_LABEL[s] })),
    canSubmit,
    submit,
  };
}
