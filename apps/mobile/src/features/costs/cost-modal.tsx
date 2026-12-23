// HOUP-219: native rich add/edit sheet for cost items. Mirrors web's
// apps/web/src/app/costs/cost-modal.tsx field set while keeping writes
// offline-safe through the caller's Legend `writeRow` path.
import * as React from 'react';
import { Pressable } from 'react-native';
import {
  Text,
  Button,
  DatePicker,
  DetailsDisclosure,
  DragNumberField,
  FieldRow,
  FormSection,
  Input,
  ItemFormSheet,
  SearchablePicker,
  SegmentedControl,
  cn,
} from '@homeup/ui';
import {
  formatMoney,
  type CostCategory,
  type CostItem,
  currencySymbol,
  useArchiveHint,
  useCostForm,
  CADENCE_LABEL,
  COST_CADENCE_OPTIONS,
} from '@homeup/core';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { CostDocuments } from './cost-documents';
import { CostBankLink } from './cost-bank-link';
import { CategoryChip } from './cost-card';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet header wears the section's identity tile.
const COSTS_SECTION = { id: 'costs', Icon: sectionIconFor('costs') };

const CADENCE_SEGMENTS = COST_CADENCE_OPTIONS.map((c) => ({ value: c, label: CADENCE_LABEL[c] }));

interface CostModalProps {
  open: boolean;
  item?: CostItem;
  groupId: string;
  currentUserId: string | null;
  /** HOUP-147: pre-fill a new item's name (global search "Add as..."). Ignored when `item` is set (editing). */
  defaultName?: string;
  /** Pre-fill a new item's date, YYYY-MM-DD (Home's "add to this day"). */
  defaultStartDate?: string;
  /** Pre-fill a new item's category (a category's "Add a cost"). */
  defaultCategory?: CostCategory;
  /** Archive or bring back the cost; absent on servers without 'costs.redesign'. */
  onArchive?: (item: CostItem, archived: boolean) => void;
  onClose: () => void;
  onSave: (item: CostItem) => void;
}


export function CostModal({ open, item, groupId, currentUserId, defaultName, defaultStartDate, defaultCategory, onArchive, onClose, onSave }: CostModalProps) {
  const archiveHint = useArchiveHint();
  const { form, set, categoryOptions, recurring, documents, reminderInTasks, detailsCount, canSubmit, submit } = useCostForm({
    open,
    item,
    groupId,
    currentUserId,
    name: defaultName,
    category: defaultCategory,
    startDate: defaultStartDate,
    getClient: getCurrentSupabaseClient,
    onSave,
    onClose,
  });

  const previewContent = item ? (
    <>
      <CategoryChip category={form.category} />
      <Text numberOfLines={1} className="min-w-0 flex-1 font-heading text-title font-semibold text-foreground">
        {form.name || 'Edit cost'}
      </Text>
      <Text className="shrink-0 text-sm font-semibold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
        {form.is_estimate ? '~' : ''}
        {form.amount != null ? `${currencySymbol()}${form.amount.toFixed(2)}` : `${currencySymbol()}0.00`}
      </Text>
    </>
  ) : undefined;


  return (
    <ItemFormSheet
      section={COSTS_SECTION}
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={item ? 'Edit cost' : 'Add cost'}
      previewContent={previewContent}
      onSubmit={submit}
      canSubmit={canSubmit}
    >
      <FormSection>
        <FieldRow label="Name" required>
          <Input value={form.name} onChangeText={(name) => set({ name })} placeholder="e.g. Rent, Netflix, Internet" autoFocus />
        </FieldRow>

        <FieldRow
          label="Amount"
          action={
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: form.is_estimate }}
              accessibilityLabel="Estimate"
              onPress={() => set({ is_estimate: !form.is_estimate })}
              hitSlop={8}
            >
              <Text className={cn('text-xs font-medium', form.is_estimate ? 'text-primary' : 'text-muted-foreground')}>
                {form.is_estimate ? 'Estimate' : 'Exact'}
              </Text>
            </Pressable>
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
            accessibilityLabel="Amount"
          />
        </FieldRow>

        <FieldRow label="Category">
          <SearchablePicker
            options={categoryOptions}
            value={form.category}
            onChange={(category) => set({ category: category as CostCategory })}
            placeholder="Category..."
            searchPlaceholder="Search..."
            ariaLabel="Category"
          />
        </FieldRow>

        <FieldRow label="Frequency">
          <SegmentedControl
            options={CADENCE_SEGMENTS}
            value={form.cadence}
            onChange={(cadence) => set({ cadence })}
            wrap
            size="sm"
            accessibilityLabel="Frequency"
          />
        </FieldRow>

        <FieldRow label="Notes">
          <Input
            value={form.notes}
            onChangeText={(notes) => set({ notes })}
            placeholder="Any details..."
            multiline
            className="h-20 text-top"
          />
        </FieldRow>
      </FormSection>

      {item?.id ? (
        <CostBankLink
          costItemId={item.id}
          category={form.category as CostCategory}
          amountCents={Math.round((form.amount ?? 0) * 100)}
          estimate={form.is_estimate}
          onAmount={(cents) => set({ amount: cents / 100 })}
          line={item}
          onMerged={onClose}
        />
      ) : null}

      {recurring && item?.id && onArchive ? (
        <FormSection title="Price from a date">
          {(item.price_changes ?? []).map((c) => (
            <Text key={c.from} className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {formatMoney(c.amount)} from {c.from}
            </Text>
          ))}
          <FieldRow label="New price starts" hint="Earlier months keep the old price.">
            <DatePicker value={form.priceFrom} onChange={(priceFrom) => set({ priceFrom })} />
          </FieldRow>
          {form.priceFrom ? (
            <FieldRow label="New price">
              <DragNumberField value={form.newPrice} onChange={(newPrice) => set({ newPrice })} step={1} min={0} precision={2} prefix={currencySymbol()} placeholder="0.00" accessibilityLabel="New price" />
            </FieldRow>
          ) : null}
        </FormSection>
      ) : null}

      {item?.id && onArchive ? (
        <FormSection>
          <Button
            variant="outline"
            onPress={() => {
              onArchive(item, !item.archived);
              onClose();
            }}
          >
            {item.archived ? 'Bring back' : 'Archive'}
          </Button>
          {!item.archived ? (
            <Text className="text-caption text-muted-foreground">{archiveHint}</Text>
          ) : null}
        </FormSection>
      ) : null}

      {detailsCount > 0 && (
        <DetailsDisclosure count={detailsCount}>
          {recurring && (
            <FormSection title="Contract">
              <FieldRow label="Provider">
                <Input value={form.provider} onChangeText={(provider) => set({ provider })} placeholder="e.g. AGL, Telstra" />
              </FieldRow>

              <FieldRow
                label="Contract start"
                action={
                  form.start_date ? (
                    <Button size="xs" variant="ghost" onPress={() => set({ start_date: '' })}>
                      Clear
                    </Button>
                  ) : undefined
                }
              >
                <DatePicker value={form.start_date} onChange={(v) => set({ start_date: v })} />
              </FieldRow>

              <FieldRow
                label="Contract end"
                action={
                  form.end_date ? (
                    <Button size="xs" variant="ghost" onPress={() => set({ end_date: '' })}>
                      Clear
                    </Button>
                  ) : undefined
                }
              >
                <DatePicker value={form.end_date} onChange={(v) => set({ end_date: v })} />
              </FieldRow>

              <FieldRow
                label="Discount / intro-rate ends"
                hint={reminderInTasks ? 'A reminder will appear in Tasks before this date.' : "You'll get a reminder before this date."}
                action={
                  form.discount_end_date ? (
                    <Button size="xs" variant="ghost" onPress={() => set({ discount_end_date: '' })}>
                      Clear
                    </Button>
                  ) : undefined
                }
              >
                <DatePicker value={form.discount_end_date} onChange={(v) => set({ discount_end_date: v })} />
              </FieldRow>
            </FormSection>
          )}

          {documents && (
            <FormSection>
              <FieldRow label="Attachments">
                {item?.id ? (
                  <CostDocuments costItemId={item.id} groupId={groupId} />
                ) : (
                  <Text className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                    Save this cost first, then reopen it to attach a bill, receipt or contract.
                  </Text>
                )}
              </FieldRow>
            </FormSection>
          )}
        </DetailsDisclosure>
      )}
    </ItemFormSheet>
  );
}
