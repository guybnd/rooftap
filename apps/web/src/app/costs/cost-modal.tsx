'use client';

import { createClient } from '@/lib/supabase/client';
import type { CostItem, CostCategory } from '@homeup/core';
import { useCostForm, COST_CADENCE_CHOICES } from '@homeup/core';
import { currencySymbol, formatMoney } from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow, DetailsDisclosure } from '@/components/ui/item-form-sheet';
import { DragNumberField } from '@/components/ui/drag-number-field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { Input } from '@/components/ui/input';
import { CostDocuments } from '@/app/costs/cost-documents';
import { sectionIconFor } from '@/lib/section-icons';
import { CategoryGlyph } from './category-glyph';
import { CostBankLink } from './cost-bank-link';

// Hearth v2 (E1): the sheet header wears the section's identity tile.
const COSTS_SECTION = { id: 'costs', Icon: sectionIconFor('costs') };

interface CostModalProps {
  isOpen: boolean;
  item?: CostItem;
  groupId: string;
  defaultCategory?: CostCategory;
  /** Pre-fill the name for new costs (ignored when `item` is provided). */
  defaultName?: string;
  /** Pre-fill the date for new costs, YYYY-MM-DD (ignored when `item` is provided). */
  defaultStartDate?: string;
  onClose: () => void;
  onSave: (item: CostItem) => void;
  /** When provided, a Delete button is shown (edit mode only). */
  onDelete?: (itemId: string) => void;
  /** Archive or bring back the cost; absent on servers without 'costs.redesign'. */
  onArchive?: (item: CostItem, archived: boolean) => void;
}

export function CostModal({ isOpen, item, groupId, defaultCategory, defaultName, defaultStartDate, onClose, onSave, onDelete, onArchive }: CostModalProps) {
  const { form, set, categoryOptions, recurring, documents, reminderInTasks, detailsCount, canSubmit, submit } = useCostForm({
    open: isOpen,
    item,
    groupId,
    name: defaultName,
    category: defaultCategory,
    startDate: defaultStartDate,
    getClient: createClient,
    onSave,
    onClose,
  });

  return (
    <ItemFormSheet
      section={COSTS_SECTION}
      isOpen={isOpen}
      onClose={onClose}
      title={item ? 'Edit cost' : 'Add cost'}
      previewContent={
        item ? (
          <>
            <CategoryGlyph category={form.category} />
            <span className="min-w-0 flex-1 truncate font-heading text-base font-semibold text-foreground">
              {form.name || 'Edit cost'}
            </span>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
              {form.is_estimate ? '≈' : ''}{currencySymbol()}{(form.amount ?? 0).toFixed(2)}
            </span>
          </>
        ) : undefined
      }
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={
        item && onDelete
          ? () => {
              onDelete(item.id);
              onClose();
            }
          : undefined
      }
      deleteConfirmTitle={item ? `Delete "${item.name}"?` : undefined}
    >
      <FormSection>
        <div className="grid grid-cols-[3fr_1fr] gap-3">
          <FieldRow label="Name" htmlFor="cost-name" required>
            <Input
              id="cost-name"
              autoFocus
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="e.g., Electricity"
            />
          </FieldRow>
          <FieldRow
            label="Amount"
            action={
              <button
                type="button"
                role="switch"
                aria-checked={form.is_estimate}
                aria-label="Estimate"
                onClick={() => set({ is_estimate: !form.is_estimate })}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                {form.is_estimate ? '≈' : 'Exact'}
              </button>
            }
          >
            <DragNumberField
              value={form.amount}
              onChange={(amount) => set({ amount })}
              step={1}
              min={0}
              precision={2}
              prefix={currencySymbol()}
              placeholder="0.00"
              ariaLabel="Amount"
            />
          </FieldRow>
        </div>

        {/* Category then cadence, each a full row: six cadence segments in a
            half-width column wrapped to three lines on a phone. */}
        <div className="grid gap-3">
          <FieldRow label="Category">
            <SearchablePicker
              options={categoryOptions}
              value={form.category}
              onChange={(category) => set({ category: category as CostCategory })}
              placeholder="Category…"
              searchPlaceholder="Search…"
              ariaLabel="Category"
            />
          </FieldRow>
          <FieldRow label="Cadence">
            <SegmentedControl
              options={COST_CADENCE_CHOICES}
              value={form.cadence}
              onChange={(cadence) => set({ cadence })}
              wrap
              size="sm"
              ariaLabel="Cadence"
            />
          </FieldRow>
        </div>

        <FieldRow label="Notes">
          <textarea
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 placeholder:text-muted-foreground"
            rows={2}
            placeholder="Any details…"
          />
        </FieldRow>
      </FormSection>

      {item?.id && (
        <CostBankLink
          costItemId={item.id}
          category={form.category}
          amountCents={Math.round((form.amount ?? 0) * 100)}
          estimate={form.is_estimate}
          onAmount={(cents) => set({ amount: cents / 100 })}
          line={item}
          onMerged={onClose}
        />
      )}

      {recurring && item?.id && onArchive && (
        <FormSection title="Price from a date">
          {(item.price_changes ?? []).map((c) => (
            <p key={c.from} className="text-xs tabular-nums text-muted-foreground">
              {formatMoney(c.amount)} from {c.from}
            </p>
          ))}
          <div className="grid grid-cols-2 gap-3">
            <FieldRow label="New price starts" hint="Earlier months keep the old price.">
              <Input type="date" value={form.priceFrom} onChange={(e) => set({ priceFrom: e.target.value })} />
            </FieldRow>
            {form.priceFrom && (
              <FieldRow label="New price">
                <DragNumberField value={form.newPrice} onChange={(newPrice) => set({ newPrice })} step={1} min={0} precision={2} prefix={currencySymbol()} placeholder="0.00" ariaLabel="New price" />
              </FieldRow>
            )}
          </div>
        </FormSection>
      )}

      {item?.id && onArchive && (
        <FormSection>
          <button
            type="button"
            onClick={() => onArchive(item, !item.archived)}
            className="h-10 w-full rounded-xl border border-border bg-muted text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {item.archived ? 'Bring back' : 'Archive'}
          </button>
          {!item.archived && <p className="text-xs text-muted-foreground">Archived costs still catch their bank payments, but leave every total.</p>}
        </FormSection>
      )}

      {detailsCount > 0 && (
        <DetailsDisclosure count={detailsCount}>
          {recurring && (
            <FormSection title="Contract">
              <FieldRow label="Provider">
                <Input
                  value={form.provider}
                  onChange={(e) => set({ provider: e.target.value })}
                  placeholder="e.g., AGL, Telstra"
                />
              </FieldRow>
              <div className="grid grid-cols-2 gap-3">
                <FieldRow label="Contract start">
                  <Input
                    type="date"
                    value={form.start_date}
                    onChange={(e) => set({ start_date: e.target.value })}
                  />
                </FieldRow>
                <FieldRow label="Contract end">
                  <Input
                    type="date"
                    value={form.end_date}
                    onChange={(e) => set({ end_date: e.target.value })}
                  />
                </FieldRow>
              </div>
              <FieldRow
                label="Discount / intro-rate ends"
                hint={reminderInTasks ? 'A reminder will appear in Tasks before this date.' : "You'll get a reminder before this date."}
              >
                <Input
                  type="date"
                  value={form.discount_end_date}
                  onChange={(e) => set({ discount_end_date: e.target.value })}
                />
              </FieldRow>
            </FormSection>
          )}

          {/* Attachments (bills / receipts / contracts). CostDocuments uploads
              immediately keyed by a saved cost id, so it's only available in edit
              mode; a new cost prompts the user to save first (FLUX-182). */}
          {documents && (
            <FormSection>
              <FieldRow label="Attachments">
                {item?.id ? (
                  <CostDocuments costItemId={item.id} groupId={groupId} />
                ) : (
                  <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                    Save this cost first, then reopen it to attach a bill, receipt or contract.
                  </p>
                )}
              </FieldRow>
            </FormSection>
          )}
        </DetailsDisclosure>
      )}
    </ItemFormSheet>
  );
}
