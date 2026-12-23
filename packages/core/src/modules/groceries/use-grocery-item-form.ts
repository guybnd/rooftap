'use client';

// The grocery item sheet's logic, for both apps' sheets: what a name fills in
// from the item library, the unit an aisle brings, and the row it saves.

import { useMemo } from 'react';
import type { GroceryCustomAisle, GroceryItem, PickerOption } from '../../types';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { envRandomUUID } from '../../data/store-environment';
import { groceryItems$ } from '../../data/stores/grocery-items-store';
import { useItemForm } from '../../hooks/use-item-form';
import { AISLE_ORDER, getAisleMeta } from './groceries';
import { groceryStatusPatch } from './grocery-items';
import { resolveItemDefaults, type LibraryOverride } from './item-library';

export interface GroceryItemForm {
  name: string;
  aisle: string;
  status: GroceryItem['status'];
  quantity: number | null;
  unit: string;
  /** Dollars as typed, or null while empty. */
  price: number | null;
  shelfLifeDays: number | null;
  expiryDate: string;
  notes: string;
  assignedTo: string | null;
  /** Always shows on Home when it is needed. */
  essential: boolean;
}

/** The fields, and which of the two the library can fill hold the person's own answer. */
type Typed = GroceryItemForm & { ownPrice: boolean; ownShelfLife: boolean };

export function useGroceryItemForm({
  open,
  item,
  groupId,
  currentUserId,
  need = false,
  name = '',
  aisle = 'other',
  customAisles,
  aisleUnits,
  library,
  onSave,
  onClose,
}: {
  open: boolean;
  /** Edit this one; omit to add. */
  item?: GroceryItem;
  groupId: string;
  currentUserId: string | null;
  /** Someone adds this one again: it opens as needed, and saving puts it back on the list. */
  need?: boolean;
  /** What a new item starts with. Ignored when editing. */
  name?: string;
  aisle?: string;
  customAisles?: GroceryCustomAisle[];
  /** Each aisle's usual unit. */
  aisleUnits?: Record<string, string>;
  library?: Map<string, LibraryOverride>;
  onSave: (item: GroceryItem) => void;
  onClose: () => void;
}) {
  const { form: typed, start: opened, set, update } = useItemForm<Typed>(open, () => ({
    name: item?.name ?? name,
    aisle: item?.aisle ?? aisle,
    status: need ? 'needed' : (item?.status ?? 'needed'),
    quantity: item?.quantity ?? null,
    unit: item ? (item.unit ?? '') : (aisleUnits?.[aisle] ?? ''),
    price: item?.price_cents != null ? item.price_cents / 100 : null,
    shelfLifeDays: item?.shelf_life_days ?? null,
    expiryDate: item?.expiry_date ?? '',
    notes: item?.notes ?? '',
    assignedTo: item?.assigned_to ?? null,
    essential: item?.is_essential ?? false,
    ownPrice: item?.price_cents != null,
    ownShelfLife: item?.shelf_life_days != null,
  }));
  // What the item was, not what `need` made of it: that is a change to save, too.
  const start = need && item ? { ...opened, status: item.status } : opened;
  // A new name fills in the price and shelf life the library knows of it. They
  // follow the name, and a library that lands late, until the person sets them:
  // "Oat" on the way to "Oat milk" must not leave its own price behind.
  const { name: typedName } = typed;
  const known = useMemo(
    () => (typedName.length > 2 && typedName !== start.name ? resolveItemDefaults(typedName, library) : null),
    [typedName, start.name, library],
  );
  const knownPrice = known?.priceCents != null ? known.priceCents / 100 : null;
  const form: Typed = {
    ...typed,
    price: typed.ownPrice ? typed.price : knownPrice,
    shelfLifeDays: typed.ownShelfLife ? typed.shelfLifeDays : known?.days || null,
  };
  const aisleOptions = useMemo<PickerOption[]>(
    () => [...AISLE_ORDER.map((a) => ({ value: a, primary: getAisleMeta(a).label })), ...(customAisles ?? []).map((a) => ({ value: a.name, primary: a.name }))],
    [customAisles],
  );
  const canSubmit = !!form.name.trim();

  const submit = () => {
    if (!canSubmit) return;
    const live = item && liveRow(groceryItems$, item);
    const fieldsOf = (f: GroceryItemForm) => ({
      name: f.name.trim(),
      aisle: f.aisle,
      status: f.status,
      quantity: f.quantity,
      unit: f.unit.trim() || null,
      notes: f.notes.trim() || null,
      price_cents: f.price != null ? Math.round(f.price * 100) : null,
      shelf_life_days: f.shelfLifeDays,
      expiry_date: f.expiryDate || null,
      is_essential: f.essential,
      assigned_to: f.assignedTo,
    });
    const fields = fieldsOf(form);
    const changed = JSON.stringify(fields) !== JSON.stringify(fieldsOf(start));
    // A status picked here is a new status now, with all that goes with it (when it was bought, the recipe's note).
    const moved = form.status !== start.status && form.status !== live?.status ? groceryStatusPatch(form.status, { priceCents: fields.price_cents }) : {};
    onSave(
      live
        ? { ...mergeEdit(live, { ...live, ...fieldsOf(start) }, { ...live, ...fields }), ...moved, ...(changed ? { updated_by: currentUserId } : {}) }
        : {
            id: envRandomUUID(),
            group_id: groupId,
            ...fields,
            updated_by: currentUserId,
            private: false,
            template_key: null,
            sort_order: 0,
            created_by: currentUserId,
            // Null times mark it new for the store.
            created_at: null as unknown as string,
            updated_at: null as unknown as string,
            deleted: false,
            recurrence_days: null,
            last_price: null,
            lowest_price: null,
            recipe_note: null,
            recipe_source_id: null,
            re_add_snoozed_until: null,
            re_add_dismissed_at: null,
            ...groceryStatusPatch(form.status, { priceCents: fields.price_cents }),
          },
    );
    onClose();
  };

  return {
    form: form as GroceryItemForm,
    // A number field also reports its value when it is only tapped and left: the same number is not an answer.
    set: (patch: Partial<GroceryItemForm>) =>
      set({
        ...patch,
        ...('price' in patch && patch.price !== form.price && { ownPrice: true }),
        ...('shelfLifeDays' in patch && patch.shelfLifeDays !== form.shelfLifeDays && { ownShelfLife: true }),
      }),
    setName: (next: string) => set({ name: next }),
    /** Moves it to an aisle. A new item takes that aisle's unit, unless a unit was picked by hand. */
    setAisle: (next: string) =>
      update((f) => {
        const usual = !item && (f.unit === '' || f.unit === (aisleUnits?.[f.aisle] ?? ''));
        return { ...f, aisle: next, unit: usual ? (aisleUnits?.[next] ?? f.unit) : f.unit };
      }),
    aisleOptions,
    /** The price as cents, for the sheet's header. */
    priceCents: form.price != null ? Math.round(form.price * 100) : null,
    canSubmit,
    submit,
  };
}
