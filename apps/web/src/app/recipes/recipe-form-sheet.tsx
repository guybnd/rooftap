'use client';

// FLUX-189: create/edit a recipe. Built on the shared FLUX-182 sheet
// (ItemFormSheet/FormSection/FieldRow), mirroring grocery-item-modal.tsx.
//
// Ingredient rows carry the three rev-3 controls: a Name autocomplete
// (IngredientNameInput — suggestions from grocery items + prior ingredient names,
// annotated with the current have/need status), a unit-aware drag-to-adjust Qty
// (DragNumberField, step from stepForUnit), and a bounded Unit dropdown
// (SearchablePicker over UNITS). Persistence is delegated to the page via onSave.
//
// FLUX-202: instructions are edited as an ordered step-row list (add/remove/
// reorder) instead of a free textarea — for BOTH the parsed-from-photo and
// manual-entry paths — and folded to/from the `instructions` text column via
// stepsFromInstructions/instructionsFromSteps. Also adds servings/prep/cook
// time + source inputs, a clickable source-photo thumbnail (drafts and any
// recipe with a linked document), and an explicit Discard action for drafts
// (Save already exists on the sheet and flips draft -> false, i.e. publishes).

import { X, Plus, ChevronUp, ChevronDown, Check, Timer } from "@/components/ui/icons";
import type { GroceryItem, Recipe, RecipeIngredient } from '@homeup/core';
import {
  RECIPE_METHODS,
  methodMeta,
  stepForUnit,
  suggestedTimer,
  type RecipeStepTimer,
  useRecipeForm,
} from '@homeup/core';
import { EntityPhotoThumbnail } from '@/components/documents/entity-photo-thumbnail';
import { ItemFormSheet, FormSection, FieldRow } from '@/components/ui/item-form-sheet';
import { DragNumberField } from '@/components/ui/drag-number-field';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { IngredientNameInput } from '@/components/ui/ingredient-name-input';
import { TagInput } from '@/components/ui/tag-input';
import { Input } from '@/components/ui/input';
import { IngredientQuickEditorSheet } from './ingredient-quick-editor-sheet';
import { cn } from '@/lib/utils';

interface RecipeFormSheetProps {
  /** Household staples and taught names (useRecipeMatch). Defaults when omitted. */
  staples?: ReadonlySet<string>;
  aliases?: ReadonlyMap<string, string>;
  /** Draft review: Accept or Reject teaches future scans (alias, item). */
  onRemember?: (alias: string, itemName: string) => void;
  isOpen: boolean;
  /** Present in edit mode. */
  recipe?: Recipe;
  /** Existing ingredients for the recipe being edited (sorted or not). */
  ingredients?: RecipeIngredient[];
  groupId: string;
  /** Active grocery items — for name suggestions + status annotation. Empty when recipes.groceries is off. */
  groceryItems: GroceryItem[];
  /** All recipe ingredients across recipes — for the name suggestion union. */
  allIngredients: RecipeIngredient[];
  /** Cuisine tags seen across existing recipes — for the tag autocomplete. */
  cuisineSuggestions: string[];
  onClose: () => void;
  /** Hand back the final recipe + its ingredient rows; the page persists + diffs. */
  onSave: (recipe: Recipe, ingredients: RecipeIngredient[], removed: string[]) => void;
  /** Present only for a draft recipe — renders an explicit Discard footer action. */
  onDiscard?: (recipe: Recipe) => void;
  /**
   * FLUX-205 (P2) — present only for the draft-review caller (recipes/page.tsx's
   * `openReview`). Suggestion-chip Accept and the quick-editor's descriptor/qty/
   * unit/match edits all write straight to the live store (not `form.rows`), same
   * as the recipe detail page's per-row quick-editor.
   */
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
  isOpen,
  recipe,
  ingredients,
  groupId,
  groceryItems,
  allIngredients,
  cuisineSuggestions,
  onClose,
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
    open: isOpen,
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
    onClose,
  });

  return (
    <>
    <ItemFormSheet
      isOpen={isOpen}
      onClose={onClose}
      title={recipe ? (recipe.draft ? 'Review scanned recipe' : 'Edit recipe') : 'New recipe'}
      icon={form.method ? methodMeta(form.method).emoji : '🍽️'}
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={discard}
      deleteLabel="Discard"
    >
      <FormSection>
        <FieldRow label="Title" htmlFor="recipe-title" required>
          <Input
            id="recipe-title"
            autoFocus
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="e.g. Lasagna"
          />
        </FieldRow>

        {recipe?.source_type === 'photo' && (
          <FieldRow label="Source photo">
            <EntityPhotoThumbnail entityType="recipe" entityId={recipe.id} label="View original photo" />
          </FieldRow>
        )}

        <FieldRow label="Method" hint="Optional, tap again to clear">
          <div className="grid grid-cols-4 gap-1.5">
            {RECIPE_METHODS.map((m) => {
              const meta = methodMeta(m);
              const active = form.method === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMethod(m)}
                  aria-pressed={active}
                  className={cn(
                    'flex flex-col items-center gap-0.5 rounded-lg border px-1 py-2 text-xs font-medium transition-colors',
                    active
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/60',
                  )}
                >
                  <span className="text-base leading-none">{meta.emoji}</span>
                  {meta.label}
                </button>
              );
            })}
          </div>
        </FieldRow>

        <FieldRow label="Cuisine">
          <TagInput
            tags={form.cuisines}
            onChange={(cuisines) => set({ cuisines })}
            suggestions={cuisineSuggestions}
            placeholder="e.g. italian, comfort…"
          />
        </FieldRow>

        <div className="grid grid-cols-3 gap-2">
          <FieldRow label="Servings">
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              value={form.servings ?? ''}
              onChange={(e) => set({ servings: e.target.value === '' ? null : Number(e.target.value) })}
              placeholder="–"
            />
          </FieldRow>
          <FieldRow label="Prep (min)">
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              value={form.prepMinutes ?? ''}
              onChange={(e) => set({ prepMinutes: e.target.value === '' ? null : Number(e.target.value) })}
              placeholder="–"
            />
          </FieldRow>
          <FieldRow label="Cook (min)">
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              value={form.cookMinutes ?? ''}
              onChange={(e) => set({ cookMinutes: e.target.value === '' ? null : Number(e.target.value) })}
              placeholder="–"
            />
          </FieldRow>
        </div>

        <FieldRow label="Source" hint="Optional, where this recipe came from">
          <Input
            value={form.source}
            onChange={(e) => set({ source: e.target.value })}
            placeholder="e.g. Grandma's recipe card"
          />
        </FieldRow>
      </FormSection>

      <FormSection title="Ingredients">
        {/* H2: a status word, not a tinted callout. */}
        {suggestionCount > 0 && (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-warning">
              {suggestionCount} suggested match{suggestionCount === 1 ? '' : 'es'}
            </span>{' '}
            to review
          </p>
        )}
        {/* H4: ingredient rows are hairline-divided inside the group, not
            bordered boxes inside it. */}
        <div className="divide-y divide-border/60">
          {rows.map((row) => {
            const { ingredient, review } = row;
            return (
              <div key={row.key} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <IngredientNameInput
                      value={row.name}
                      onChange={(name) => setRow(row.key, { name })}
                      suggestions={nameSuggestions}
                      annotate={annotateName}
                      ariaLabel="Ingredient name"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    aria-label="Remove ingredient"
                    className="-mr-1.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-destructive"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <DragNumberField
                    value={row.quantity}
                    onChange={(quantity) => setRow(row.key, { quantity })}
                    step={stepForUnit(row.unit)}
                    min={0}
                    precision={2}
                    trimTrailingZeros
                    allowEmpty
                    suffix={row.unit || undefined}
                    placeholder="Qty"
                    ariaLabel="Quantity"
                  />
                  <SearchablePicker
                    options={unitOptions}
                    value={row.unit}
                    onChange={(unit) => setRow(row.key, { unit })}
                    placeholder="Unit"
                    searchPlaceholder="Search units…"
                    ariaLabel="Unit"
                  />
                </div>

                {review?.kind === 'suggestion' && ingredient && (
                  <div className="mt-2 rounded-xl bg-muted/50 p-2">
                    <p className="mb-1.5 text-xs text-muted-foreground">
                      <span className="font-medium text-warning">Match?</span>{' '}
                      <span className="font-medium text-foreground">{review.candidate.name}</span>
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => acceptMatch(ingredient.id, review.candidate.name)}
                        className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background text-sm font-medium text-foreground hover:bg-accent"
                      >
                        <Check className="h-4 w-4" />
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => rejectMatch(ingredient.id)}
                        className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <X className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                {review?.kind === 'staple' && onCreateGroceryItemForIngredient && (
                  <p className="mt-2 text-xs text-muted-foreground">Staple, never added to the list</p>
                )}

                {/* Modules: "new item" means not on the shopping list yet, so it needs
                    recipes and groceries (module-features.ts); the caller omits the
                    grocery actions when that feature is off. */}
                {review?.kind === 'new' && ingredient && onCreateGroceryItemForIngredient && (
                  <button
                    type="button"
                    onClick={() => editor.show(ingredient.id)}
                    className="relative mt-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New item, tap to link or create
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-dashed border-border px-4 text-sm text-muted-foreground hover:border-primary hover:text-primary"
        >
          <Plus className="h-4 w-4" />
          Add ingredient
        </button>
      </FormSection>

      <FormSection title="Steps">
        <div className="space-y-2">
          {form.steps.map((step, idx) => (
            <div key={step.key} className="flex items-start gap-2">
              <span className="mt-1.5 w-4 shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground">
                {idx + 1}.
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <textarea
                  value={step.text}
                  onChange={(e) => setStep(step.key, { text: e.target.value })}
                  placeholder={`Step ${idx + 1}…`}
                  rows={2}
                  className="w-full resize-y rounded-lg border border-border bg-background px-3 py-1.5 text-sm outline-none focus:border-ring placeholder:text-muted-foreground"
                />
                {withSteps && (
                  <StepTimersEditor
                    timers={step.timers}
                    stepText={step.text}
                    onChange={(timers) => setStep(step.key, { timers })}
                  />
                )}
              </div>
              {/* M2: the reorder pair splits the two-line step's height
                  between two 28px targets rather than two 14px glyphs. */}
              <div className="flex shrink-0 flex-col">
                <button
                  type="button"
                  onClick={() => moveStep(step.key, -1)}
                  disabled={idx === 0}
                  aria-label="Move step up"
                  className="inline-flex h-7 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => moveStep(step.key, 1)}
                  disabled={idx === form.steps.length - 1}
                  aria-label="Move step down"
                  className="inline-flex h-7 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => removeStep(step.key)}
                aria-label="Remove step"
                className="-mr-1.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-destructive"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={addStep}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-dashed border-border px-4 text-sm text-muted-foreground hover:border-primary hover:text-primary"
        >
          <Plus className="h-4 w-4" />
          Add step
        </button>
      </FormSection>
    </ItemFormSheet>

    {reviewing && (
      <IngredientQuickEditorSheet
        key={editor.open ? `quick-${editor.id}` : 'quick-closed'}
        isOpen={editor.open}
        ingredient={editor.ingredient}
        recipeTitle={form.title || recipe?.title || ''}
        groceryItems={groceryItems}
        allIngredients={allIngredients}
        focusMatch
        onClose={editor.close}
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
    <div className="space-y-1.5">
      {timers.map((t, i) => (
        <div key={i} className="flex items-center gap-2">
          <Timer className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <input
            value={t.label}
            onChange={(e) => patch(i, { label: e.target.value })}
            aria-label="Timer name"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-ring"
          />
          <input
            type="number"
            inputMode="decimal"
            min={0.5}
            step={0.5}
            value={Math.round((t.seconds / 60) * 10) / 10}
            onChange={(e) => {
              const minutes = Number(e.target.value);
              if (Number.isFinite(minutes) && minutes > 0) patch(i, { seconds: Math.round(minutes * 60) });
            }}
            aria-label="Timer minutes"
            className="h-9 w-16 rounded-lg border border-border bg-background px-2 text-right text-sm tabular-nums outline-none focus:border-ring"
          />
          <span className="text-xs text-muted-foreground">min</span>
          <button
            type="button"
            onClick={() => onChange(timers.filter((_, j) => j !== i))}
            aria-label="Remove timer"
            className="-mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-destructive"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={add}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Plus className="h-3.5 w-3.5" />
        Add timer
      </button>
    </div>
  );
}
