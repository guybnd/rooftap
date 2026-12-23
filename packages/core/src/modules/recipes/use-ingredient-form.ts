'use client';

// The ingredient quick editor's logic, for both apps' sheets: one ingredient's
// words, amount and unit, the grocery item it stands for, and a new item for
// it. A link is a name, not an id: recipes and groceries match by name.

import { useMemo } from 'react';
import type { GroceryItem, PickerOption, RecipeIngredient } from '../../types';
import { useItemForm } from '../../hooks/use-item-form';
import { INGREDIENT_STATUS_META } from './recipe-parts';
import { ingredientMatchKey, ingredientStatus, itemMatchLibrary, matchIngredientToGrocery, norm, rankItemMatches, UNITS } from './recipes';
import type { NewIngredientItem } from './use-recipe-form';

const UNIT_OPTIONS: PickerOption[] = UNITS.map((u) => ({ value: u.value, primary: u.label }));

export function useIngredientForm({
  open,
  ingredient,
  groceryItems,
  allIngredients,
  onSaveIngredient,
  onRemoveIngredient,
  onToggleGroceryStatus,
  onCreateGroceryItem,
  onClose,
}: {
  open: boolean;
  /** Null for a moment when the row was deleted elsewhere while the sheet closes. */
  ingredient: RecipeIngredient | null;
  groceryItems: GroceryItem[];
  allIngredients: RecipeIngredient[];
  onSaveIngredient: (patch: Partial<RecipeIngredient>) => void;
  onRemoveIngredient: (id: string) => void;
  /** Left out, with the next one, when recipes and groceries are not linked. */
  onToggleGroceryStatus?: (match: GroceryItem) => void;
  onCreateGroceryItem?: (input: NewIngredientItem) => void;
  onClose: () => void;
}) {
  const matchKey = ingredient ? ingredientMatchKey(ingredient) : '';
  const { form, set } = useItemForm(open, () => ({
    name: ingredient?.name ?? '',
    quantity: ingredient?.quantity ?? null,
    unit: ingredient?.unit ?? '',
    newName: matchKey,
    newQuantity: null as number | null,
    newUnit: '',
    newStatus: 'needed' as GroceryItem['status'],
  }));
  const linksGroceries = !!onToggleGroceryStatus && !!onCreateGroceryItem;
  const match = linksGroceries ? matchIngredientToGrocery(matchKey, groceryItems) : null;
  const linkedTo = norm(ingredient?.item_name ?? '');
  const candidates = useMemo(
    () =>
      (matchKey ? rankItemMatches(matchKey, itemMatchLibrary(groceryItems, allIngredients)) : []).map((c) => {
        const status = linksGroceries ? ingredientStatus(c.name, groceryItems) : 'none';
        return { name: c.name, linked: norm(c.name) === linkedTo, status: status === 'none' ? null : INGREDIENT_STATUS_META[status] };
      }),
    [matchKey, groceryItems, allIngredients, linksGroceries, linkedTo],
  );
  const canSubmit = !!form.name.trim();
  const canCreate = !!form.newName.trim();
  return {
    form,
    set,
    unitOptions: UNIT_OPTIONS,
    linksGroceries,
    /** The grocery item this ingredient stands for, and what the list says about it. */
    match,
    matchStatus: match ? INGREDIENT_STATUS_META[match.status] : null,
    candidates,
    pickMatch: (name: string | null) => onSaveIngredient({ item_name: name }),
    canCreate,
    createItem: () => {
      if (canCreate) onCreateGroceryItem?.({ name: form.newName.trim(), quantity: form.newQuantity, unit: form.newUnit || null, status: form.newStatus });
    },
    remove: () => {
      if (ingredient) onRemoveIngredient(ingredient.id);
      onClose();
    },
    canSubmit,
    submit: () => {
      if (!canSubmit) return;
      onSaveIngredient({ name: form.name.trim(), quantity: form.quantity, unit: form.unit || null });
      onClose();
    },
  };
}
