'use client';

// HOUP-434: add or edit a Shopper item (Hearth E1-E4, the pull-up editor).
// What it is, the words to search for, a target price that raises the
// alert, the budget, and when it's needed by. Prices are found by the server
// after save. Native twin: apps/mobile/src/features/shopper/want-form-sheet.tsx.
import { DatePicker } from '@/components/date-picker';
import { ShoppingBag } from "@/components/ui/icons";
import {
  type ShopperWant,
  useWantForm,
} from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow } from '@/components/ui/item-form-sheet';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useDataCache } from '@/lib/data-cache';
import { KeepFromField } from './keep-from-field';

const SHOPPER_SECTION = { id: 'shopper', Icon: ShoppingBag };

export function WantFormSheet({
  isOpen,
  want,
  groupId,
  currency,
  onClose,
  onSave,
  onDelete,
}: {
  isOpen: boolean;
  /** Edit this one; omit to add. */
  want?: ShopperWant;
  groupId: string;
  currency: string;
  onClose: () => void;
  onSave: (want: ShopperWant, isNew: boolean) => void;
  onDelete?: (want: ShopperWant) => void;
}) {
  const { memberProfiles } = useDataCache();
  const { form, set, symbol, kept, statusOptions, canSubmit, submit } = useWantForm({ open: isOpen, want, groupId, currency, memberProfiles, onSave, onClose });

  return (
    <ItemFormSheet
      section={SHOPPER_SECTION}
      isOpen={isOpen}
      onClose={onClose}
      title={want ? 'Edit item' : 'Add something to buy'}
      onSubmit={submit}
      submitLabel={want ? 'Save' : 'Add'}
      canSubmit={canSubmit}
      onDelete={want && onDelete ? () => onDelete(want) : undefined}
      deleteLabel="Delete item"
    >
      <FormSection>
        <FieldRow label="What is it" htmlFor="want-title" required>
          <Input
            id="want-title"
            autoFocus={!want}
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="Sony Bravia 7, 65 inch"
            maxLength={120}
          />
        </FieldRow>
        <FieldRow label="Search for" htmlFor="want-query" hint="The model or words stores use. Leave blank to search the name.">
          <Input id="want-query" value={form.query} onChange={(e) => set({ query: e.target.value })} placeholder="K-65XR70" maxLength={160} />
        </FieldRow>
        <div className="grid grid-cols-2 gap-3">
          <FieldRow label="Tell me under" htmlFor="want-target">
            <Input
              id="want-target"
              inputMode="decimal"
              value={form.target}
              onChange={(e) => set({ target: e.target.value })}
              placeholder={`${symbol}1,700`}
            />
          </FieldRow>
          <FieldRow label="Budget" htmlFor="want-budget">
            <Input
              id="want-budget"
              inputMode="decimal"
              value={form.budget}
              onChange={(e) => set({ budget: e.target.value })}
              placeholder={`${symbol}2,000`}
            />
          </FieldRow>
        </div>
        <FieldRow label="Need it by">
          <DatePicker value={form.needBy} onChange={(needBy) => set({ needBy })} emptyLabel="Any time" />
        </FieldRow>
        <FieldRow label="Status">
          <SegmentedControl
            ariaLabel="Status"
            value={form.status}
            onChange={(status) => set({ status })}
            options={statusOptions}
          />
        </FieldRow>
        <FieldRow label="Notes" htmlFor="want-notes">
          <textarea
            id="want-notes"
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            rows={2}
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
          />
        </FieldRow>
        {kept && <p className="text-xs text-muted-foreground">{kept}</p>}
      </FormSection>
      {!want && <KeepFromField value={form.hiddenFrom} onChange={(hiddenFrom) => set({ hiddenFrom })} />}
    </ItemFormSheet>
  );
}
