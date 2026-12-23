// HOUP-93: native Recipes — create/edit form sheet. Faithful-but-focused port
// of apps/web/src/app/recipes/recipe-form-sheet.tsx: title/method/cuisine/
// servings/prep/cook/source + ingredient rows (name/qty/unit) + ordered step
// rows.
//
// HOUP-153: adds the FLUX-205 draft-review machinery web already has — a
// draft recipe now reaches native via the camera-scan pipeline
// (recipe-capture.ts). Per-row Accept/Reject suggestion chips (computeReviewState,
// pure core rankItemMatches) and the source-photo thumbnail port over.
//
// HOUP-231: wires in the full ingredient quick-editor sheet (the "new item"
// create/link flow) for the draft-review case too — mirrors web
// recipe-form-sheet.tsx:227-261,522-660. `IngredientQuickEditorSheet` was
// already fully ported (native-only, wired on the detail screen); this just
// mounts it here as well.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { X, Plus, ChevronUp, ChevronDown, Check, Timer } from '@homeup/ui/src/icons';
import { IngredientQuickEditorSheet } from './ingredient-quick-editor-sheet';
import {
  Text,
  ItemFormSheet,
  FormSection,
  FieldRow,
  DragNumberField,
  Input,
  SearchablePicker,
  IngredientNameInput,
  TagInput,
  cn,
  haptics,
} from '@homeup/ui';
import {
  RECIPE_METHODS,
  methodMeta,
  stepForUnit,
  suggestedTimer,
  type RecipeStepTimer,
  type GroceryItem,
  type Recipe,
  type RecipeIngredient,
  useRecipeForm,
} from '@homeup/core';
import { EntityPhotoThumbnail } from '@/components/documents/entity-photo-thumbnail';

interface RecipeFormSheetProps {
  /** Household staples and taught names (useRecipeMatch). Defaults when omitted. */
  staples?: ReadonlySet<string>;
  aliases?: ReadonlyMap<string, string>;
  /** Draft review: Accept or Reject teaches future scans (alias, item). */
  onRemember?: (alias: string, itemName: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present in edit mode. */
  recipe?: Recipe;
  /** Existing ingredients for the recipe being edited. */
  ingredients?: RecipeIngredient[];
  groupId: string;
  /** Active grocery items — for name suggestions + status annotation. Empty when recipes.groceries is off. */
  groceryItems: GroceryItem[];
  /** All recipe ingredients across recipes — for the name suggestion union. */
  allIngredients: RecipeIngredient[];
  /** Cuisine tags seen across existing recipes — for the tag autocomplete. */
  cuisineSuggestions: string[];
  /** Hand back the final recipe + its ingredient rows; the caller persists + diffs. */
  onSave: (recipe: Recipe, ingredients: RecipeIngredient[], removed: string[]) => void;
  /** Present only for a draft recipe — renders an explicit Discard footer action. */
  onDiscard?: (recipe: Recipe) => void;
  /** Draft-review only — Accept and any future direct-store edits write here. */
  onPatchIngredient?: (id: string, patch: Partial<RecipeIngredient>) => void;
  /** Draft-review only — the quick-editor's "Remove" action (soft delete). */
  onRemoveIngredientRow?: (id: string) => void;
  /** Draft-review only — flips a linked grocery item's Have/Need status. Omitted when recipes.groceries is off. */
  onToggleGroceryItemStatus?: (match: GroceryItem) => void;
  /** Draft-review only — creates a grocery item and links it to the ingredient. Omitted when recipes.groceries is off. */
  onCreateGroceryItemForIngredient?: (
    ingredient: RecipeIngredient,
    input: { name: string; quantity: number | null; unit: string | null; status: GroceryItem['status'] },
  ) => void;
}

export function RecipeFormSheet({
  open,
  onOpenChange,
  recipe,
  ingredients,
  groupId,
  groceryItems,
  allIngredients,
  cuisineSuggestions,
  onSave,
  onDiscard,
  onPatchIngredient,
  onRemoveIngredientRow,
  onToggleGroceryItemStatus,
  onCreateGroceryItemForIngredient,
  staples,
  aliases,
  onRemember,
}: RecipeFormSheetProps) {
  const {
    form,
    set,
    withSteps,
    unitOptions,
    nameSuggestions,
    annotateName,
    toggleMethod,
    rows,
    setRow,
    addRow,
    removeRow,
    setStep,
    addStep,
    removeStep,
    moveStep,
    reviewing,
    suggestionCount,
    acceptMatch,
    rejectMatch,
    editor,
    canSubmit,
    submit,
    discard,
  } = useRecipeForm({
    open,
    recipe,
    ingredients,
    groupId,
    groceryItems,
    allIngredients,
    staples,
    aliases,
    onRemember,
    onPatchIngredient,
    onRemoveIngredientRow,
    onCreateGroceryItemForIngredient,
    onSave,
    onDiscard,
    onClose: () => onOpenChange(false),
  });

  return (
    <>
    <ItemFormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={recipe ? (recipe.draft ? 'Review scanned recipe' : 'Edit recipe') : 'New recipe'}
      icon={form.method ? methodMeta(form.method).emoji : '🍽️'}
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={discard}
      deleteLabel="Discard"
      deleteConfirmMessage="This discards the scanned recipe."
    >
      <FormSection>
        <FieldRow label="Title" required>
          <Input
            autoFocus
            value={form.title}
            onChangeText={(title) => set({ title })}
            placeholder="e.g. Lasagna"
          />
        </FieldRow>

        {recipe?.source_type === 'photo' && (
          <FieldRow label="Source photo">
            <EntityPhotoThumbnail entityType="recipe" entityId={recipe.id} label="View original photo" />
          </FieldRow>
        )}

        <FieldRow label="Method" hint="Optional, tap again to clear">
          <View className="flex-row flex-wrap gap-1.5">
            {RECIPE_METHODS.map((m) => {
              const meta = methodMeta(m);
              const active = form.method === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => toggleMethod(m)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  className={cn(
                    'basis-[23%] items-center gap-0.5 rounded-lg border px-1 py-2',
                    active ? 'border-primary bg-primary/10' : 'border-border bg-muted/40',
                  )}
                >
                  <Text className="text-base leading-none">{meta.emoji}</Text>
                  <Text className="text-xs font-medium text-foreground">{meta.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </FieldRow>

        <FieldRow label="Cuisine">
          <TagInput
            tags={form.cuisines}
            onChange={(cuisines) => set({ cuisines })}
            suggestions={cuisineSuggestions}
            placeholder="e.g. italian, comfort…"
          />
        </FieldRow>

        <View className="flex-row gap-2">
          <FieldRow label="Servings" className="flex-1">
            <Input
              keyboardType="number-pad"
              value={form.servings != null ? String(form.servings) : ''}
              onChangeText={(v) => set({ servings: v.trim() === '' ? null : Number(v) })}
              placeholder="–"
            />
          </FieldRow>
          <FieldRow label="Prep (min)" className="flex-1">
            <Input
              keyboardType="number-pad"
              value={form.prepMinutes != null ? String(form.prepMinutes) : ''}
              onChangeText={(v) => set({ prepMinutes: v.trim() === '' ? null : Number(v) })}
              placeholder="–"
            />
          </FieldRow>
          <FieldRow label="Cook (min)" className="flex-1">
            <Input
              keyboardType="number-pad"
              value={form.cookMinutes != null ? String(form.cookMinutes) : ''}
              onChangeText={(v) => set({ cookMinutes: v.trim() === '' ? null : Number(v) })}
              placeholder="–"
            />
          </FieldRow>
        </View>

        <FieldRow label="Source" hint="Optional, where this recipe came from">
          <Input
            value={form.source}
            onChangeText={(source) => set({ source })}
            placeholder="e.g. Grandma's recipe card"
          />
        </FieldRow>
      </FormSection>

      <FormSection title="Ingredients">
        {/* H2: a status word, not a tinted callout. */}
        {suggestionCount > 0 && (
          <Text className="text-xs text-muted-foreground">
            <Text className="font-medium text-warning">
              {suggestionCount} suggested match{suggestionCount === 1 ? '' : 'es'}
            </Text>{' '}
            to review
          </Text>
        )}
        {/* H4: ingredient rows are hairline-divided inside the group, not
            bordered boxes inside it. */}
        <View>
          {rows.map((row, rowIdx) => {
            const { ingredient, review } = row;
            return (
              <View
                key={row.key}
                className={cn(rowIdx > 0 && 'border-t border-border/60', rowIdx > 0 ? 'pt-2.5' : '', rowIdx < rows.length - 1 ? 'pb-2.5' : '')}
              >
                <View className="flex-row items-start gap-2">
                  <View className="min-w-0 flex-1">
                    <IngredientNameInput
                      value={row.name}
                      onChange={(name) => setRow(row.key, { name })}
                      suggestions={nameSuggestions}
                      annotate={annotateName}
                    />
                  </View>
                  <Pressable
                    onPress={() => removeRow(row.key)}
                    hitSlop={4}
                    accessibilityLabel="Remove ingredient"
                    className="-mr-1.5 h-9 w-9 items-center justify-center rounded-lg"
                  >
                    <X size={16} className="text-muted-foreground" />
                  </Pressable>
                </View>
                <View className="mt-2 flex-row gap-2">
                  <DragNumberField
                    className="flex-1"
                    value={row.quantity}
                    onChange={(quantity) => setRow(row.key, { quantity })}
                    step={stepForUnit(row.unit)}
                    min={0}
                    precision={2}
                    trimTrailingZeros
                    allowEmpty
                    suffix={row.unit || undefined}
                    placeholder="Qty"
                    accessibilityLabel="Quantity"
                  />
                  <SearchablePicker
                    className="flex-1"
                    options={unitOptions}
                    value={row.unit}
                    onChange={(unit) => setRow(row.key, { unit })}
                    placeholder="Unit"
                    searchPlaceholder="Search units…"
                    ariaLabel="Unit"
                  />
                </View>

                {review?.kind === 'suggestion' && ingredient && (
                  <View className="mt-2 rounded-xl bg-muted/50 p-2">
                    <Text className="mb-1.5 text-xs text-muted-foreground">
                      <Text className="font-medium text-warning">Match?</Text>{' '}
                      <Text className="font-medium text-foreground">{review.candidate.name}</Text>
                    </Text>
                    <View className="flex-row gap-2">
                      <Pressable
                        onPress={() => {
                          haptics.tick();
                          acceptMatch(ingredient.id, review.candidate.name);
                        }}
                        accessibilityRole="button"
                        className="h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg border border-border bg-background"
                      >
                        <Check size={16} className="text-foreground" />
                        <Text className="text-sm font-medium text-foreground">Accept</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          haptics.tick();
                          rejectMatch(ingredient.id);
                        }}
                        accessibilityRole="button"
                        className="h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg"
                      >
                        <X size={16} className="text-muted-foreground" />
                        <Text className="text-sm font-medium text-muted-foreground">Reject</Text>
                      </Pressable>
                    </View>
                  </View>
                )}

                {review?.kind === 'staple' && onCreateGroceryItemForIngredient && (
                  <Text className="mt-2 text-xs text-muted-foreground">Staple, never added to the list</Text>
                )}

                {/* Modules: "new item" means not on the shopping list yet, so it needs
                    recipes and groceries (module-features.ts); the caller omits the
                    grocery actions when that feature is off. */}
                {review?.kind === 'new' && ingredient && onCreateGroceryItemForIngredient && (
                  <Pressable
                    onPress={() => editor.show(ingredient.id)}
                    accessibilityRole="button"
                    hitSlop={{ top: 6, bottom: 6 }}
                    className="mt-2 h-8 flex-row items-center gap-1.5 self-start rounded-full border border-dashed border-border px-3"
                  >
                    <Plus size={14} className="text-muted-foreground" />
                    <Text className="text-xs font-medium text-muted-foreground">New item, tap to link or create</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
        <Pressable
          onPress={addRow}
          className="h-11 flex-row items-center gap-1.5 self-start rounded-lg border border-dashed border-border px-4"
        >
          <Plus size={14} className="text-muted-foreground" />
          <Text className="text-sm text-muted-foreground">Add ingredient</Text>
        </Pressable>
      </FormSection>

      <FormSection title="Steps">
        <View className="gap-2">
          {form.steps.map((step, idx) => (
            <View key={step.key} className="flex-row items-start gap-2">
              <Text className="mt-2.5 w-4 shrink-0 text-right text-xs font-medium text-muted-foreground">
                {idx + 1}.
              </Text>
              <View className="min-w-0 flex-1 gap-1.5">
                <Input
                  value={step.text}
                  onChangeText={(text) => setStep(step.key, { text })}
                  placeholder={`Step ${idx + 1}…`}
                  multiline
                  numberOfLines={2}
                />
                {withSteps && (
                  <StepTimersEditor
                    timers={step.timers}
                    stepText={step.text}
                    onChange={(timers) => setStep(step.key, { timers })}
                  />
                )}
              </View>
              {/* M2: the reorder pair splits the step's height between two
                  28px targets rather than two 15px glyphs. */}
              <View className="shrink-0">
                <Pressable
                  onPress={() => moveStep(step.key, -1)}
                  disabled={idx === 0}
                  hitSlop={{ left: 4, right: 4 }}
                  accessibilityLabel="Move step up"
                  className="h-7 w-9 items-center justify-center"
                >
                  <ChevronUp size={15} className={idx === 0 ? 'text-muted-foreground/30' : 'text-muted-foreground'} />
                </Pressable>
                <Pressable
                  onPress={() => moveStep(step.key, 1)}
                  disabled={idx === form.steps.length - 1}
                  hitSlop={{ left: 4, right: 4 }}
                  accessibilityLabel="Move step down"
                  className="h-7 w-9 items-center justify-center"
                >
                  <ChevronDown
                    size={15}
                    className={idx === form.steps.length - 1 ? 'text-muted-foreground/30' : 'text-muted-foreground'}
                  />
                </Pressable>
              </View>
              <Pressable
                onPress={() => removeStep(step.key)}
                hitSlop={4}
                accessibilityLabel="Remove step"
                className="-mr-1.5 h-9 w-9 items-center justify-center rounded-lg"
              >
                <X size={15} className="text-muted-foreground" />
              </Pressable>
            </View>
          ))}
        </View>
        <Pressable
          onPress={addStep}
          className="h-11 flex-row items-center gap-1.5 self-start rounded-lg border border-dashed border-border px-4"
        >
          <Plus size={14} className="text-muted-foreground" />
          <Text className="text-sm text-muted-foreground">Add step</Text>
        </Pressable>
      </FormSection>
    </ItemFormSheet>

    {reviewing && (
      <IngredientQuickEditorSheet
        key={editor.open ? `quick-${editor.id}` : 'quick-closed'}
        open={editor.open}
        onOpenChange={(next) => !next && editor.close()}
        ingredient={editor.ingredient}
        recipeTitle={form.title || recipe?.title || ''}
        groceryItems={groceryItems}
        allIngredients={allIngredients}
        focusMatch
        onSaveIngredient={editor.save}
        onRemoveIngredient={editor.remove}
        onToggleGroceryStatus={onToggleGroceryItemStatus}
        onCreateGroceryItem={editor.createItem}
        onEditFullRecipe={editor.close}
      />
    )}
    </>
  );
}

/**
 * Recipes v2: a step's timers in the form. Each timer is a name and minutes;
 * "Add timer" starts from the time the step's text names, if any.
 */
function StepTimersEditor({
  timers,
  stepText,
  onChange,
}: {
  timers: RecipeStepTimer[];
  stepText: string;
  onChange: (timers: RecipeStepTimer[]) => void;
}) {
  const patch = (i: number, p: Partial<RecipeStepTimer>) =>
    onChange(timers.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const add = () => onChange([...timers, suggestedTimer(stepText) ?? { label: 'Timer', seconds: 300 }]);
  return (
    <View className="gap-1.5">
      {timers.map((t, i) => (
        <View key={i} className="flex-row items-center gap-2">
          <Timer size={14} className="text-muted-foreground" />
          <Input
            className="h-9 min-w-0 flex-1"
            value={t.label}
            onChangeText={(label) => patch(i, { label })}
            accessibilityLabel="Timer name"
          />
          <MinutesInput seconds={t.seconds} onChange={(seconds) => patch(i, { seconds })} />
          <Text className="text-xs text-muted-foreground">min</Text>
          <Pressable
            onPress={() => onChange(timers.filter((_, j) => j !== i))}
            hitSlop={4}
            accessibilityLabel="Remove timer"
            className="-mr-1 h-9 w-9 items-center justify-center rounded-lg"
          >
            <X size={14} className="text-muted-foreground" />
          </Pressable>
        </View>
      ))}
      <Pressable
        onPress={add}
        accessibilityRole="button"
        className="h-9 flex-row items-center gap-1.5 self-start rounded-lg px-2"
      >
        <Plus size={13} className="text-muted-foreground" />
        <Text className="text-xs text-muted-foreground">Add timer</Text>
      </Pressable>
    </View>
  );
}

/** Minutes as typed text, so "1." and an empty field survive while typing. */
function MinutesInput({ seconds, onChange }: { seconds: number; onChange: (seconds: number) => void }) {
  const [text, setText] = React.useState(String(Math.round((seconds / 60) * 10) / 10));
  return (
    <Input
      className="h-9 w-16 text-right"
      style={{ fontVariant: ['tabular-nums'] }}
      keyboardType="decimal-pad"
      value={text}
      onChangeText={(next) => {
        setText(next);
        const minutes = Number(next.replace(',', '.'));
        if (Number.isFinite(minutes) && minutes > 0) onChange(Math.round(minutes * 60));
      }}
      accessibilityLabel="Timer minutes"
    />
  );
}
