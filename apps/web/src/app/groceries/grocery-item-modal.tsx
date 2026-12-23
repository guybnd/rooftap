'use client';

import { DatePicker } from "@/components/date-picker";
import type { GroceryItem, GroceryCustomAisle } from '@homeup/core';
import { getAisleMeta, currencySymbol, GROCERY_STATUS_OPTIONS, useGroceryItemForm } from '@homeup/core';
import { getGroceryEmoji } from '@homeup/core';
import { GroceryGlyph } from '@/components/grocery-glyph';
import { type LibraryOverride } from '@homeup/core';
import { formatMoney } from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow, DetailsDisclosure } from '@/components/ui/item-form-sheet';
import { DragNumberField } from '@/components/ui/drag-number-field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { Input } from '@/components/ui/input';
import { Star } from "@/components/ui/icons";
import { cn } from '@/lib/utils';
import { useDataCache } from '@/lib/data-cache';

interface GroceryItemModalProps {
  isOpen: boolean;
  item?: GroceryItem;
  /** Adding `item` again: it opens as needed (core useGroceryItemForm). */
  need?: boolean;
  groupId: string;
  defaultAisle?: string;
  customAisles?: GroceryCustomAisle[];
  library?: Map<string, LibraryOverride>;
  /** FLUX-65: per-aisle default unit; prefills the unit for new items. */
  aisleUnits?: Record<string, string>;
  /** Pre-fill the name for new items (ignored when `item` is provided). */
  defaultName?: string;
  onClose: () => void;
  onSave: (item: GroceryItem) => void;
  /** FLUX-234: when provided (edit mode), an Archive button replaces the missing
   *  delete action — learns the item to the library, then removes it (same
   *  semantics as the row card's Archive, see `page.tsx`'s `handleArchive`). */
  onArchive?: (item: GroceryItem) => void;
}

export function GroceryItemModal({
  isOpen,
  item,
  need,
  groupId,
  defaultAisle,
  customAisles,
  library,
  aisleUnits,
  defaultName,
  onClose,
  onSave,
  onArchive,
}: GroceryItemModalProps) {
  const { currentUserId } = useDataCache();
  const { form, set, setName, setAisle, aisleOptions, priceCents, canSubmit, submit } = useGroceryItemForm({
    open: isOpen,
    item,
    need,
    groupId,
    currentUserId,
    name: defaultName,
    aisle: defaultAisle,
    customAisles,
    aisleUnits,
    library,
    onSave,
    onClose,
  });

  const emoji = form.name
    ? getGroceryEmoji(form.name, form.aisle)
    : getAisleMeta(form.aisle, customAisles).icon;
  const headerEmoji = typeof emoji === 'string' && emoji.length <= 4 ? emoji : '🛒';

  // FLUX-234: live preview header (emoji + name + price), same pattern as the
  // row card's PopMenu previewContent — plus the Essential star, relocated here
  // from the field list. Only shown editing an existing item; a brand-new item
  // keeps the plain icon/title header (nothing yet to preview).
  const previewContent = item ? (
    <>
      <GroceryGlyph emoji={headerEmoji} size={20} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
        {form.name || 'Edit item'}
      </span>
      {priceCents != null && (
        <span className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground">
          {formatMoney(priceCents)}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={form.essential}
        aria-label={form.essential ? 'Essential' : 'Mark as essential'}
        title={form.essential ? 'Essential' : 'Mark as essential'}
        onClick={() => set({ essential: !form.essential })}
        className={cn(
          'shrink-0 rounded-full p-1 transition-colors',
          form.essential ? 'text-warning' : 'text-muted-foreground hover:text-warning/80'
        )}
      >
        <Star className={cn('h-4 w-4', form.essential && 'fill-current')} />
      </button>
    </>
  ) : undefined;

  return (
    <ItemFormSheet
      isOpen={isOpen}
      onClose={onClose}
      title={item ? 'Edit item' : 'Add grocery'}
      icon={<GroceryGlyph emoji={headerEmoji} size={24} />}
      previewContent={previewContent}
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={item && onArchive ? () => onArchive(item) : undefined}
      deleteLabel="Archive"
    >
      <FormSection>
        <FieldRow label="Name" htmlFor="grocery-name" required>
          <Input
            id="grocery-name"
            autoFocus
            value={form.name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Milk"
          />
        </FieldRow>

        {/* Stacked on phones: Need / Have / Got overflowed its half-width
            cell at 390px. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FieldRow label="Status">
            <SegmentedControl
              options={GROCERY_STATUS_OPTIONS}
              value={form.status}
              onChange={(status) => set({ status })}
              ariaLabel="Status"
            />
          </FieldRow>
          <FieldRow label="Aisle">
            <SearchablePicker
              options={aisleOptions}
              value={form.aisle}
              onChange={setAisle}
              placeholder="Choose an aisle…"
              searchPlaceholder="Search aisles…"
              ariaLabel="Aisle"
            />
          </FieldRow>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <FieldRow label="Qty">
            <DragNumberField
              value={form.quantity}
              onChange={(quantity) => set({ quantity })}
              step={1}
              min={0}
              precision={2}
              trimTrailingZeros
              placeholder="–"
              ariaLabel="Quantity"
            />
          </FieldRow>
          <FieldRow label="Price">
            <DragNumberField
              value={form.price}
              onChange={(price) => set({ price })}
              step={0.5}
              min={0}
              precision={2}
              prefix={currencySymbol()}
              placeholder="–"
              ariaLabel="Price"
            />
          </FieldRow>
          <FieldRow label="Shelf life">
            <DragNumberField
              value={form.shelfLifeDays}
              onChange={(shelfLifeDays) => set({ shelfLifeDays })}
              step={1}
              min={0}
              precision={0}
              suffix="days"
              placeholder="–"
              ariaLabel="Estimated shelf life in days"
            />
          </FieldRow>
        </div>
      </FormSection>

      <DetailsDisclosure count={3}>
        <FieldRow label="Unit">
          <Input
            value={form.unit}
            onChange={(e) => set({ unit: e.target.value })}
            placeholder="kg, L, pack…"
          />
        </FieldRow>

        <FieldRow label="Actual expiry">
          {/* Audit pick offsys A: the app's own date spinner, never the browser's mm/dd/yyyy field. */}
          <DatePicker
            value={form.expiryDate}
            onChange={(v) => set({ expiryDate: v })}
            emptyLabel="No expiry set"
          />
        </FieldRow>

        <FieldRow label="Notes">
          <Input
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="Brand, size, any details…"
          />
        </FieldRow>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
