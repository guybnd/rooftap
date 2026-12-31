'use client';

// FLUX-189: Recipes — recipe detail (the cross-section nexus).
//
// Owns: the live ingredient↔grocery status view, the inline per-ingredient status
// toggle + "＋ Add to list", the bulk "Add missing to groceries", editing via the
// shared form sheet, and delete. Grocery writes go through the grocery store's
// useStoreHelpers so a status flip here re-renders the groceries page live
// (Legend-State cross-section reactivity). Matching + note rules come from
// @/lib/recipes so every surface agrees.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Plus,
  Check,
  RotateCcw,
  ShoppingCart,
  Users,
  Timer,
  Flame,
  ChefHat,
  Play,
} from "@/components/ui/icons";
import { api } from '@/lib/api-client';
import { useDataCache } from '@/lib/data-cache';
import {
  INGREDIENT_STATUS_META,
  type GroceryItem,
  type RecipeIngredient,
  recipeGlyph,
  cookModeHref,
  useRecipePage,
  ingredientAmount,
} from '@homeup/core';
import { LoadingPage } from '@/components/ui/page-loading';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ListGroup } from '@/components/ui/list-item';
import { navLinkClickHandler, clearPortalMorphOnSettle } from '@/lib/view-transitions';
import { EntityPhotoThumbnail } from '@/components/documents/entity-photo-thumbnail';
import { RecipeFormSheet } from '../recipe-form-sheet';
import { RecipeSteps } from '../recipe-steps';
import { RecipePhoto } from '../recipe-photo';
import { PerServing } from '../nutrition-card';
import { LiveCookCard } from '@/components/cook/cook-card';
import { LiveStepTimerChip } from '@/components/cook/step-timer-chip';
import { askTimerNotificationPermission } from '@/components/cook/cook-alarms';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { IngredientQuickEditorSheet } from '../ingredient-quick-editor-sheet';
import { AddMissingSheet } from '../add-missing-sheet';
import { useLongPress } from '@/hooks/use-long-press';
import { PopMenu, MenuItem } from '@/app/setup/pop-menu';
import { cn } from '@/lib/utils';
import { useWideLayout } from '@/lib/desktop-layout';

export default function RecipeDetailPage() {
  const router = useRouter();
  const wide = useWideLayout();
  const params = useParams<{ id: string }>();
  const recipeId = params.id;
  const { group, currentUserId, loading: cacheLoading } = useDataCache();

  // Hearth §8.1 portal jump: only claim the shared `portal-recipe-<id>`
  // view-transition-name when this page was actually reached via a portal
  // tap (grocery-item-card.tsx sets `data-nav-transition="portal"` on <html>
  // before navigating) — otherwise a plain descend/direct load would also
  // pop this title in on its own, fighting the whole-page slide.
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (titleRef.current && document.documentElement.dataset.navTransition === 'portal') {
      const name = `portal-recipe-${recipeId}`;
      titleRef.current.style.viewTransitionName = name;
      // FLUX-1553 review: clear the name once this transition settles —
      // otherwise it stays on the title forever, detaching it from the
      // page-level slide group on the *next* navigation (e.g. Back).
      clearPortalMorphOnSettle(titleRef.current, name);
    }
  }, [recipeId]);

  const page = useRecipePage({
    groupId: group?.id,
    currentUserId,
    recipeId,
    api,
    onDeleted: () => router.push('/recipes'),
    askTimerAlerts: askTimerNotificationPermission,
  });
  const { recipe, ingredients, facts, steps, cook, cooks, clockOn, pane, groceriesLinked } = page;

  if (cacheLoading || !page.ready) return <LoadingPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;
  if (!recipe || !facts)
    return (
      <div className="p-6 text-muted-foreground">
        Recipe not found.{' '}
        <Link href="/recipes" className="text-primary hover:text-primary/80">
          Back to all recipes
        </Link>
      </div>
    );

  const { kind, hasStats, have, total, ready, missing } = facts;

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-6xl lg:px-8' : 'max-w-2xl')}>
      {/* Header */}
      <div className="flex items-center gap-2">
        <Link
          href="/recipes"
          aria-label="Back to recipes"
          className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={navLinkClickHandler('back', router, '/recipes')}
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        {/* The recipe's own glyph (content), in the same tile its row wears. */}
        <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted text-lg">
          {recipeGlyph(recipe.title, recipe.method)}
        </span>
        {/* Wraps to a second line rather than truncating beside the actions. */}
        <h1 ref={titleRef} className="line-clamp-2 min-w-0 flex-1 text-2xl font-bold leading-tight text-foreground">
          {recipe.title}
        </h1>
        {steps.length > 0 && (
          <Link
            href={cookModeHref(recipe.id)}
            aria-label="Cook mode"
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-primary hover:bg-muted"
          >
            <Play className="h-4 w-4" />
            {/* On a phone the title needs the room: the icon alone, as the native screen does. */}
            <span className="hidden sm:inline">Cook mode</span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => page.setEditing(true)}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Edit recipe"
        >
          <Pencil className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => void page.deleteRecipe()}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
          aria-label="Delete recipe"
        >
          <Trash2 className="h-5 w-5" />
        </button>
      </div>

      {/* The recipe's picture, and the way to take, upload or remove one. */}
      <RecipePhoto recipe={recipe} groupId={group.id} canChange={page.photosOn} onChange={(path) => page.patchRecipe(recipe.id, { photo_path: path })} />

      {/* To try: a tagged idea, in the book; Keep drops the tag. */}
      {page.toTryOn && recipe.to_try && (
        <div className="flex items-center gap-3 rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)]">
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            Tagged To try. Keep it once you like it, and the tag goes.
          </p>
          <button
            type="button"
            onClick={() => page.setToTry(false)}
            className="inline-flex h-11 shrink-0 items-center rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
          >
            Keep
          </button>
        </div>
      )}

      {/* Facts + fill bar: one v2 card. Meta words are plain text (pill shape
          means tappable, PC1); servings and times use Lucide, not emoji. */}
      {(kind || hasStats || groceriesLinked) && (
        <div className="space-y-3 rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)]">
          {(kind || groceriesLinked) && (
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{kind}</span>
              {ready ? (
                <span className="font-medium text-success">Can make now</span>
              ) : groceriesLinked && total > 0 ? (
                <span className="tabular-nums">
                  {have} of {total} have
                </span>
              ) : null}
            </div>
          )}
          {groceriesLinked && total > 0 && <ProgressBar value={have} total={total} className="h-[3px]" />}
          {hasStats && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {recipe.servings != null && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Users className="h-3.5 w-3.5" />
                  {recipe.servings} servings
                </span>
              )}
              {recipe.prep_minutes != null && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Timer className="h-3.5 w-3.5" />
                  {recipe.prep_minutes} min prep
                </span>
              )}
              {recipe.cook_minutes != null && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Flame className="h-3.5 w-3.5" />
                  {recipe.cook_minutes} min cook
                </span>
              )}
            </div>
          )}
          {missing > 0 && (
            <button
              type="button"
              onClick={page.openMissing}
              className={cn(
                'inline-flex h-11 items-center gap-1.5 rounded-lg px-4 text-sm font-medium',
                // H5: one primary action per layer; Start cooking takes it when offered.
                page.canStart
                  ? 'border border-border bg-muted text-foreground hover:bg-accent'
                  : 'bg-primary text-primary-foreground hover:bg-primary/80',
              )}
            >
              <ShoppingCart className="h-4 w-4" />
              Add {missing} missing to groceries
            </button>
          )}
        </div>
      )}

      <PerServing view={page.nutrition} />

      {/* Hearth §13.7 "Desktop shell": on a wide screen the ingredients and
          the method sit side by side, the method holding still as you scroll. */}
      <div className={wide ? 'grid grid-cols-2 items-start gap-6' : 'space-y-4'}>
      {page.canStart && (
        <button
          type="button"
          onClick={page.startCooking}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/85"
        >
          <ChefHat className="h-4 w-4" />
          Start cooking
        </button>
      )}
      {cook && <LiveCookCard cook={cook} cooks={cooks} clockOn={clockOn} />}

      {!wide && steps.length > 0 && (
        <SegmentedControl
          options={[
            { value: 'ingredients', label: 'Ingredients' },
            { value: 'steps', label: `Steps · ${steps.length}` },
          ]}
          value={pane}
          onChange={page.setPane}
          ariaLabel="Recipe view"
          className="w-full"
        />
      )}
      {/* Ingredients: one list card with hairline rows (H4), not a card per row. */}
      {(wide || pane === 'ingredients' || steps.length === 0) && (
      <div className="space-y-2">
        <h2 className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
          Ingredients
        </h2>
        {ingredients.length === 0 ? (
          <p className="px-1 text-sm text-muted-foreground">No ingredients yet. Edit the recipe to add some.</p>
        ) : (
          <ListGroup>
            {ingredients.map((ing) => (
              <IngredientRow
                key={ing.id}
                ingredient={ing}
                groceriesLinked={groceriesLinked}
                match={page.itemFor(ing)}
                onAdd={() => page.addToList(ing)}
                onToggle={page.toggleItem}
                onEdit={() => page.editLine(ing)}
              />
            ))}
          </ListGroup>
        )}
      </div>
      )}

      {(wide || pane === 'steps' || steps.length === 0) && (
      <div className={cn('space-y-4', wide && 'sticky top-4')}>
      {/* Always shown: with no steps it says what adding the method unlocks. */}
      <RecipeSteps
          steps={steps}
          ingredients={ingredients}
          editor={page.stepEditor}
          cooking={!!cook}
          onOpenIngredient={page.editLine}
          currentStep={cook?.step ?? null}
          renderTimer={cooks.enabled ? (t, stepIndex, timerIndex) => <LiveStepTimerChip {...page.stepTimer(t, stepIndex, timerIndex)} /> : undefined}
        />

      {/* Source photo (FLUX-202) */}
      {recipe.source_type === 'photo' && (
        <EntityPhotoThumbnail entityType="recipe" entityId={recipe.id} label="View original photo" />
      )}
      </div>
      )}
      </div>

      {/* Quiet links under the recipe: what it does not have yet. */}
      <div className="flex flex-wrap gap-x-5">
      {page.nutrition.canAdd && (
        <button
          type="button"
          onClick={page.nutrition.openSheet}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-2 hover:text-primary/80"
        >
          Add calories and protein
        </button>
      )}

      {/* The way into To try: quiet, under the recipe; the card above takes it back out. */}
      {page.toTryOn && !recipe.to_try && (
        <button
          type="button"
          onClick={() => page.setToTry(true)}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-2 hover:text-primary/80"
        >
          Tag as To try
        </button>
      )}
      </div>

      <RecipeFormSheet
        key={page.editing ? 'edit-open' : 'edit-closed'}
        isOpen={page.editing}
        recipe={recipe}
        ingredients={ingredients}
        groupId={group.id}
        groceryItems={page.groceryItems}
        allIngredients={page.allIngredients}
        cuisineSuggestions={page.cuisineSuggestions}
        onClose={() => page.setEditing(false)}
        onSave={page.saveRecipe}
      />

      <AddMissingSheet {...page.missingSheet} />

      <IngredientQuickEditorSheet key={page.lineSheet.key} isOpen={page.lineSheet.open} onClose={page.lineSheet.close} {...page.lineSheet.form} />
    </div>
  );
}

function IngredientRow({
  ingredient,
  groceriesLinked,
  match,
  onAdd,
  onToggle,
  onEdit,
}: {
  ingredient: RecipeIngredient;
  /** recipes.groceries: the Have/Need toggle and "Add to list" only show while it's on. */
  groceriesLinked: boolean;
  match: GroceryItem | null;
  onAdd: () => void;
  onToggle: (match: GroceryItem) => void;
  /** Long-press → hold-menu → Edit opens the quick-editor sheet (FLUX-205 D5/D6). */
  onEdit: () => void;
}) {
  const amount = ingredientAmount(ingredient);

  const [holdMenuOpen, setHoldMenuOpen] = useState(false);
  const longPress = useLongPress(() => setHoldMenuOpen(true));

  return (
    <div
      {...longPress.handlers}
      className="relative flex min-h-[55px] select-none items-center gap-3 px-3 py-2.5 [-webkit-touch-callout:none]"
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-foreground">{ingredient.name}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
          {amount && <span className="tabular-nums">{amount}</span>}
          {/* Display-only linked grocery (D6): plain meta, not a chip, since
              it is not a tap target (PC1); re-pick/unlink go through the
              hold-menu, same as descriptor/qty/unit. */}
          {ingredient.item_name && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <ShoppingCart className="h-3 w-3 shrink-0" />
              <span className="truncate">{ingredient.item_name}</span>
            </span>
          )}
        </div>
      </div>
      {!groceriesLinked ? null : match ? (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onToggle(match)}
          title="Flip between Have and Need"
          aria-pressed={match.status === 'have'}
          className={cn(
            "relative inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']",
            match.status === 'have'
              ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/20'
              : 'border-border bg-muted text-foreground hover:bg-accent',
          )}
        >
          {match.status === 'have' ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5" />
          )}
          <span className={INGREDIENT_STATUS_META[match.status].className}>{INGREDIENT_STATUS_META[match.status].label}</span>
        </button>
      ) : (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onAdd}
          title="Add to shopping list"
          className="relative inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-border bg-muted px-3 text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']"
        >
          <Plus className="h-3.5 w-3.5" />
          Add to list
        </button>
      )}

      {/* Hold-menu (FLUX-205 D5) — long-press anywhere on the row opens this as a
          bottom sheet (mobileSheet); the invisible trigger only exists so the
          floating-panel desktop layout has a real anchor rect. No visible pencil
          icon on the row itself (Guy: long-press only, not tap-anywhere). */}
      <PopMenu
        open={holdMenuOpen}
        onOpenChange={setHoldMenuOpen}
        mobileSheet
        align="right"
        width="w-40"
        trigger={null}
        triggerLabel="Ingredient actions"
        triggerClassName="absolute inset-0 opacity-0 pointer-events-none"
      >
        {(close) => (
          <MenuItem
            icon={<Pencil className="h-3.5 w-3.5" />}
            onClick={() => {
              onEdit();
              close();
            }}
          >
            Edit
          </MenuItem>
        )}
      </PopMenu>
    </div>
  );
}

