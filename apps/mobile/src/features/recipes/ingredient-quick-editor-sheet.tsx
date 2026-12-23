// HOUP-93: native Recipes — per-ingredient quick-editor sheet. Faithful port
// of apps/web/src/app/recipes/ingredient-quick-editor-sheet.tsx: edit one
// RecipeIngredient's descriptor/qty/unit, flip its linked grocery item's
// Have/Need status, re-pick or unlink the canonical `item_name` match, or
// create a new grocery item and link it. Two entry points share this on
// native: the detail screen's hold-menu and "Add to list" (the web page's
// third entry point, FLUX-205's draft-review chips, is Phase-3-only).
//
// Linking is name-string based (this app's whole recipe<->grocery match is
// name-based) — "picking a match" or "creating a new item" is just writing
// `item_name` to that candidate's display name.
//
// Modules: the grocery actions (Have / Need, Create new item) need recipes and
// groceries (module-features.ts); callers omit them when that feature is off and
// the sheet keeps only the ingredient's own fields and its name match.
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Unlink } from '@homeup/ui/src/icons';
import {
  Text,
  ItemFormSheet,
  FormSection,
  FieldRow,
  DetailsDisclosure,
  DragNumberField,
  Input,
  SearchablePicker,
  cn,
} from '@homeup/ui';
import {
  stepForUnit,
  type GroceryItem,
  type RecipeIngredient,
  useIngredientForm,
} from '@homeup/core';

interface IngredientQuickEditorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The row being edited. May be briefly null (row deleted elsewhere) while closing. */
  ingredient: RecipeIngredient | null;
  recipeTitle: string;
  /** Active grocery items — for match candidates + live have/need status. */
  groceryItems: GroceryItem[];
  /** All recipe ingredients across recipes — for the match candidate library. */
  allIngredients: RecipeIngredient[];
  /** Opened via "Add to list" for an unmatched ingredient — scrolls to the Match section. */
  focusMatch?: boolean;
  /** Patches ONLY this ingredient row (name/quantity/unit/item_name). */
  onSaveIngredient: (patch: Partial<RecipeIngredient>) => void;
  onRemoveIngredient: (id: string) => void;
  /** Flips the linked grocery item's Have/Need status. Omitted when recipes.groceries is off. */
  onToggleGroceryStatus?: (match: GroceryItem) => void;
  /** Creates a new grocery item and links it (`item_name`) to this ingredient. Omitted when recipes.groceries is off. */
  onCreateGroceryItem?: (input: {
    name: string;
    quantity: number | null;
    unit: string | null;
    status: GroceryItem['status'];
  }) => void;
  /** Closes this sheet and opens the full RecipeFormSheet edit mode instead. */
  onEditFullRecipe: () => void;
}

export function IngredientQuickEditorSheet({
  open,
  onOpenChange,
  ingredient,
  recipeTitle,
  groceryItems,
  allIngredients,
  focusMatch,
  onSaveIngredient,
  onRemoveIngredient,
  onToggleGroceryStatus,
  onCreateGroceryItem,
  onEditFullRecipe,
}: IngredientQuickEditorSheetProps) {
  const { form, set, unitOptions, linksGroceries, match, matchStatus, candidates, pickMatch, canCreate, createItem, remove, canSubmit, submit } = useIngredientForm({
    open,
    ingredient,
    groceryItems,
    allIngredients,
    onSaveIngredient,
    onRemoveIngredient,
    onToggleGroceryStatus,
    onCreateGroceryItem,
    onClose: () => onOpenChange(false),
  });

  const scrollRef = React.useRef<ScrollView>(null);
  const matchSectionY = React.useRef(0);
  React.useEffect(() => {
    if (open && focusMatch) scrollRef.current?.scrollTo({ y: matchSectionY.current, animated: true });
  }, [open, focusMatch]);

  if (!ingredient) return null;

  return (
    <ItemFormSheet
      ref={scrollRef}
      open={open}
      onOpenChange={onOpenChange}
      title="Edit ingredient"
      previewContent={
        <>
          <Text numberOfLines={1} className="min-w-0 flex-1 font-heading text-base font-semibold text-foreground">
            {form.name.trim() || 'Edit ingredient'}
          </Text>
          {matchStatus && (
            <Text className={cn('shrink-0 text-xs font-medium', matchStatus.className)}>
              {matchStatus.label}
            </Text>
          )}
        </>
      }
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={remove}
      deleteLabel="Remove"
      deleteConfirmTitle={`Remove "${ingredient.name}"?`}
    >
      <Text className="text-xs text-muted-foreground">
        Editing this ingredient only, in <Text className="font-medium text-foreground">{recipeTitle}</Text>.
      </Text>

      <FormSection>
        <FieldRow label="Descriptor" required>
          <Input
            autoFocus
            value={form.name}
            onChangeText={(name) => set({ name })}
            placeholder="e.g. thinly sliced blood oranges, peeled"
          />
        </FieldRow>
      </FormSection>

      {linksGroceries && (
        <FormSection>
          <FieldRow label="Have / Need">
            {match ? (
              <Pressable
                onPress={() => onToggleGroceryStatus?.(match)}
                className={cn(
                  'flex-row items-center self-start gap-1 rounded-full border px-3 py-1.5',
                  match.status === 'have' ? 'border-primary/40 bg-primary/10' : 'border-border bg-muted',
                )}
              >
                <Text className={cn('text-sm font-medium', matchStatus?.className)}>
                  {matchStatus?.label}
                </Text>
              </Pressable>
            ) : (
              <Text className="text-sm text-muted-foreground">No linked item yet. Pick or create one below.</Text>
            )}
          </FieldRow>
        </FormSection>
      )}

      {/* Wrapped so `focusMatch` can scroll this section into view via its layout y. */}
      <View onLayout={(e) => { matchSectionY.current = e.nativeEvent.layout.y; }}>
        <FormSection title="Match">
          <View className="gap-1.5">
            {candidates.length === 0 && (
              <Text className="text-xs text-muted-foreground">
                {linksGroceries ? 'No close matches. Create a new item below.' : 'No close matches.'}
              </Text>
            )}
            {candidates.map(({ name, linked, status }) => (
                <Pressable
                  key={name}
                  onPress={() => pickMatch(name)}
                  className={cn(
                    'flex-row items-center justify-between gap-2 rounded-lg border px-3 py-2',
                    linked ? 'border-primary bg-primary/10' : 'border-border bg-muted/20',
                  )}
                >
                  <Text numberOfLines={1} className="flex-1 text-sm text-foreground">
                    {name}
                  </Text>
                  {status && (
                    <Text className={cn('shrink-0 text-xs font-medium', status.className)}>
                      {status.label}
                    </Text>
                  )}
                </Pressable>
            ))}
            {ingredient.item_name && (
              <Pressable
                onPress={() => pickMatch(null)}
                className="mt-1 flex-row items-center gap-1.5 self-start"
              >
                <Unlink size={14} className="text-muted-foreground" />
                <Text className="text-sm text-muted-foreground">Unlink item</Text>
              </Pressable>
            )}
          </View>
        </FormSection>
      </View>

      <DetailsDisclosure count={linksGroceries ? 2 : 1}>
        <FormSection>
          <View className="flex-row gap-2">
            <DragNumberField
              className="flex-1"
              value={form.quantity}
              onChange={(quantity) => set({ quantity })}
              step={stepForUnit(form.unit)}
              min={0}
              precision={2}
              trimTrailingZeros
              allowEmpty
              suffix={form.unit || undefined}
              placeholder="Qty"
              accessibilityLabel="Quantity"
            />
            <SearchablePicker
              className="flex-1"
              options={unitOptions}
              value={form.unit}
              onChange={(unit) => set({ unit })}
              placeholder="Unit"
              searchPlaceholder="Search units…"
              ariaLabel="Unit"
            />
          </View>
        </FormSection>

        {linksGroceries && (
          <FormSection title="Create new item">
            <FieldRow label="Name">
              <Input value={form.newName} onChangeText={(newName) => set({ newName })} placeholder="Canonical item name" />
            </FieldRow>
            <View className="flex-row gap-2">
              <DragNumberField
                className="flex-1"
                value={form.newQuantity}
                onChange={(newQuantity) => set({ newQuantity })}
                step={stepForUnit(form.newUnit)}
                min={0}
                precision={2}
                trimTrailingZeros
                allowEmpty
                suffix={form.newUnit || undefined}
                placeholder="Qty"
                accessibilityLabel="New item quantity"
              />
              <SearchablePicker
                className="flex-1"
                options={unitOptions}
                value={form.newUnit}
                onChange={(newUnit) => set({ newUnit })}
                placeholder="Unit"
                searchPlaceholder="Search units…"
                ariaLabel="New item unit"
              />
            </View>
            <FieldRow label="Add as">
              <View className="flex-row gap-1.5">
                <Pressable
                  onPress={() => set({ newStatus: 'have' })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: form.newStatus === 'have' }}
                  className={cn(
                    'flex-1 items-center rounded-lg border px-3 py-1.5',
                    form.newStatus === 'have' ? 'border-primary/40 bg-primary/10' : 'border-border bg-muted/20',
                  )}
                >
                  <Text
                    className={cn(
                      'text-sm font-medium',
                      form.newStatus === 'have' ? 'text-primary' : 'text-muted-foreground',
                    )}
                  >
                    Have
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => set({ newStatus: 'needed' })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: form.newStatus === 'needed' }}
                  className={cn(
                    'flex-1 items-center rounded-lg border px-3 py-1.5',
                    form.newStatus === 'needed' ? 'border-primary/40 bg-primary/10' : 'border-border bg-muted/20',
                  )}
                >
                  <Text
                    className={cn(
                      'text-sm font-medium',
                      form.newStatus === 'needed' ? 'text-primary' : 'text-muted-foreground',
                    )}
                  >
                    Need
                  </Text>
                </Pressable>
              </View>
            </FieldRow>
            <Pressable
              onPress={createItem}
              disabled={!canCreate}
              className="items-center rounded-lg border border-dashed border-border px-3 py-1.5 disabled:opacity-40"
            >
              <Text className="text-sm text-muted-foreground">Create &amp; link</Text>
            </Pressable>
          </FormSection>
        )}
      </DetailsDisclosure>

      <Pressable onPress={onEditFullRecipe} className="items-center pt-1">
        <Text className="text-xs text-muted-foreground underline">Edit full recipe</Text>
      </Pressable>
    </ItemFormSheet>
  );
}
