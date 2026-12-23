// HOUP-80: native add/edit sheet for a grocery item. Faithful-but-focused
// port of apps/web/src/app/groceries/grocery-item-modal.tsx — built on the
// same ItemFormSheet + SearchablePicker primitives the web modal already
// uses (packages/ui's native ports have matching prop shapes). HOUP-192:
// qty/price now use the native `DragNumberField` port (pointer-drag scrub +
// tap-to-type), matching web and the task/recipe modals. The web modal's
// `<input type="date">` becomes `DatePicker` (the shared in-sheet date
// picker apps/mobile already uses elsewhere, e.g. document-edit-sheet.tsx)
// since this sheet is itself a BottomSheet and can't nest another one.
import * as React from 'react';
import { View } from 'react-native';
import { Star } from '@homeup/ui/src/icons';
import {
  Text,
  ItemFormSheet,
  FormSection,
  FieldRow,
  DetailsDisclosure,
  Input,
  SearchablePicker,
  SegmentedControl,
  DatePicker,
  DragNumberField,
  Button,
  cn,
  type PickerOption,
  GroceryGlyph,
  withSheetPresence,
} from '@homeup/ui';
import {
  formatMoney,
  getGroceryEmoji,
  type GroceryCustomAisle,
  type GroceryItem,
  type LibraryOverride,
  currencySymbol,
  GROCERY_STATUS_OPTIONS,
  useGroceryItemForm,
} from '@homeup/core';

interface GroceryItemFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item?: GroceryItem;
  /** Adding `item` again: it opens as needed (core useGroceryItemForm). */
  need?: boolean;
  groupId: string;
  currentUserId: string | null;
  /** HOUP-147: pre-fill a new item's name (global search "Add as…"). Ignored when `item` is set (editing). */
  defaultName?: string;
  defaultAisle?: string;
  customAisles?: GroceryCustomAisle[];
  /** HOUP-227: per-aisle default unit; swaps the unit when the aisle changes on a new item. */
  aisleUnits?: Record<string, string>;
  libMap?: Map<string, LibraryOverride>;
  memberProfiles?: Record<string, { email: string; name: string | null; avatar: string | null }>;
  onSave: (item: GroceryItem) => void;
  onDelete?: (item: GroceryItem) => void;
}

function GroceryItemFormSheetBody({
  open,
  onOpenChange,
  item,
  need,
  groupId,
  currentUserId,
  defaultName,
  defaultAisle,
  customAisles,
  aisleUnits,
  libMap,
  memberProfiles,
  onSave,
  onDelete,
}: GroceryItemFormSheetProps) {
  const { form, set, setName, setAisle, aisleOptions, priceCents, canSubmit, submit } = useGroceryItemForm({
    open,
    item,
    need,
    groupId,
    currentUserId,
    name: defaultName,
    aisle: defaultAisle,
    customAisles,
    aisleUnits,
    library: libMap,
    onSave,
    onClose: () => onOpenChange(false),
  });

  const assigneeOptions = React.useMemo<PickerOption[]>(
    () =>
      Object.entries(memberProfiles ?? {}).map(([id, p]) => ({
        value: id,
        primary: p.name || p.email || 'Member',
      })),
    [memberProfiles]
  );

  const headerEmoji = getGroceryEmoji(form.name || 'item', form.aisle);

  // HOUP-227: live preview header (emoji + name + price + Essential star),
  // matching web grocery-item-modal.tsx:169-195. Only shown editing an
  // existing item — a brand-new item keeps the plain icon/title header
  // (nothing yet to preview), and its Essential toggle stays as a regular
  // field row below (web drops that ability entirely for new items; mobile
  // keeps it rather than regressing an existing capability).
  const previewContent = item ? (
    <>
      <GroceryGlyph emoji={headerEmoji} size={20} />
      <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-medium text-foreground">
        {form.name || 'Edit item'}
      </Text>
      {priceCents != null && (
        <Text className="shrink-0 text-sm font-medium text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {formatMoney(priceCents)}
        </Text>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        accessibilityRole="switch"
        accessibilityState={{ checked: form.essential }}
        accessibilityLabel={form.essential ? 'Essential' : 'Mark as essential'}
        onPress={() => set({ essential: !form.essential })}
        className="shrink-0"
      >
        <Star size={16} className={cn(form.essential ? 'text-warning fill-current' : 'text-muted-foreground')} />
      </Button>
    </>
  ) : undefined;

  return (
    <ItemFormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={item ? 'Edit item' : 'Add item'}
      icon={<GroceryGlyph emoji={headerEmoji} size={24} />}
      previewContent={previewContent}
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={item && onDelete ? () => onDelete(item) : undefined}
      deleteLabel="Archive"
      deleteConfirmTitle={item ? `Archive "${item.name}"?` : undefined}
      deleteConfirmMessage="Removes it from the list. You can undo from the toast that appears."
    >
      <FormSection>
        <FieldRow label="Name" required>
          <Input
            autoFocus
            value={form.name}
            onChangeText={setName}
            placeholder="e.g. Milk"
          />
        </FieldRow>
        {/* Stacked (web parity): Need / Have / Got overflowed a half-width
            cell at 390px. */}
        <FieldRow label="Status">
          <SegmentedControl options={GROCERY_STATUS_OPTIONS} value={form.status} onChange={(status) => set({ status })} accessibilityLabel="Status" />
        </FieldRow>
        <FieldRow label="Aisle">
          <SearchablePicker
            options={aisleOptions}
            value={form.aisle}
            onChange={setAisle}
            placeholder="Aisle"
            searchPlaceholder="Search aisles…"
            ariaLabel="Aisle"
          />
        </FieldRow>
        <View className="flex-row gap-2">
          <FieldRow label="Quantity" className="flex-1">
            <DragNumberField
              value={form.quantity}
              onChange={(quantity) => set({ quantity })}
              step={1}
              min={0}
              precision={2}
              trimTrailingZeros
              placeholder="1"
              accessibilityLabel="Quantity"
            />
          </FieldRow>
          <FieldRow label="Est. price" className="flex-1" hint="Used for the total estimate">
            <DragNumberField
              value={form.price}
              onChange={(price) => set({ price })}
              step={0.5}
              min={0}
              precision={2}
              prefix={currencySymbol()}
              placeholder="0.00"
              accessibilityLabel="Estimated price"
            />
          </FieldRow>
          <FieldRow label="Shelf life" className="flex-1" hint="Days">
            <Input keyboardType="number-pad" value={form.shelfLifeDays == null ? '' : String(form.shelfLifeDays)} onChangeText={(text) => set({ shelfLifeDays: text.replace(/\D/g, '') ? Number(text.replace(/\D/g, '')) : null })} placeholder="–" />
          </FieldRow>
        </View>
        {assigneeOptions.length > 0 && (
          <FieldRow label="Assigned to" action={form.assignedTo && <Button size="sm" variant="ghost" onPress={() => set({ assignedTo: null })}>Clear</Button>}>
            <SearchablePicker
              options={assigneeOptions}
              value={form.assignedTo}
              onChange={(assignedTo) => set({ assignedTo })}
              placeholder="Unassigned"
              searchPlaceholder="Search members…"
              ariaLabel="Assigned to"
            />
          </FieldRow>
        )}
        {!item && (
          <FieldRow label="Essential" hint="Pinned to the Home hub while needed">
            <Button size="sm" variant={form.essential ? 'default' : 'outline'} onPress={() => set({ essential: !form.essential })}>
              {form.essential ? 'Yes' : 'No'}
            </Button>
          </FieldRow>
        )}
      </FormSection>

      <DetailsDisclosure count={3}>
        <FieldRow label="Unit">
          <Input value={form.unit} onChangeText={(unit) => set({ unit })} placeholder="e.g. kg" />
        </FieldRow>
        <FieldRow
          label="Actual expiry"
          action={form.expiryDate !== '' && <Button size="xs" variant="ghost" onPress={() => set({ expiryDate: '' })}>Clear</Button>}
        >
          <DatePicker value={form.expiryDate} onChange={(expiryDate) => set({ expiryDate })} />
        </FieldRow>
        <FieldRow label="Notes">
          <Input value={form.notes} onChangeText={(notes) => set({ notes })} placeholder="Optional" multiline numberOfLines={2} />
        </FieldRow>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}

/** Renders nothing while closed (ui SheetPresence), so a screen that keeps it mounted pays nothing for it (HOUP-966). */
export const GroceryItemFormSheet = withSheetPresence(GroceryItemFormSheetBody);
