// HOUP-93: native Recipes — recipe detail (the cross-section nexus). Faithful
// port of apps/web/src/app/recipes/[id]/page.tsx: the live ingredient<->grocery
// status view, inline per-ingredient status toggle + "+ Add to list", bulk
// "Add missing to groceries", hold-to-edit -> quick-editor sheet, full edit via
// the shared form sheet, and delete. Grocery writes go through the grocery
// store's useStoreHelpers so a status flip here re-renders the groceries
// screen live (Legend-State cross-section reactivity).
//
// Deferred vs. the web page (named, not dropped): the Hearth §8.1 portal-jump
// view-transition-name claim (groceries -> recipe) has no native equivalent —
// expo-router transitions are a plain descend here; the source-photo
// thumbnail is scan-only (Phase 3, out of scope).
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecipePhoto } from '@/features/recipes/recipe-photo';
import { useLocalSearchParams, useRouter } from 'expo-router';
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
} from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  BottomSheet,
  Card,
  HoldFillOverlay,
  ListGroup,
  ProgressBar,
  LoadingPage,
  ScreenBackground,
  SegmentedControl,
  haptics,
  useHoldFill,
  cn,
  memoRow,
} from '@homeup/ui';
import {
  recipeGlyph,
  cookModeHref,
  type GroceryItem,
  type RecipeIngredient,
  INGREDIENT_STATUS_META,
  useRecipePage,
  ingredientAmount,
} from '@homeup/core';
import { api } from '@/lib/api-client';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { RecipeFormSheet } from '@/features/recipes/recipe-form-sheet';
import { IngredientQuickEditorSheet } from '@/features/recipes/ingredient-quick-editor-sheet';
import { RecipeSteps } from '@/features/recipes/recipe-steps';
import { PerServing } from '@/features/recipes/nutrition-card';
import { AddMissingSheet } from '@/features/recipes/add-missing-sheet';
import { LiveCookCard } from '@/features/cook/cook-card';
import { LiveStepTimerChip } from '@/features/cook/step-timer-chip';
import { askTimerNotificationPermission } from '@/features/cook/cook-alarms';
import { useOpenRoute } from '@/lib/tab-routes';

export default function RecipeDetailScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const openRoute = useOpenRoute();
  const { id: recipeId } = useLocalSearchParams<{ id: string }>();
  const { group, currentUserId, loading: cacheLoading } = useDataCache();
  const page = useRecipePage({
    groupId: group?.id,
    currentUserId,
    recipeId,
    api,
    onDeleted: () => openRoute('/recipes'),
    askTimerAlerts: askTimerNotificationPermission,
  });
  const { recipe, ingredients, facts, steps, cook, cooks, clockOn, pane, groceriesLinked } = page;

  if (cacheLoading || !page.ready) return <LoadingPage />;

  if (!group) {
    return <NoGroupScreen />;
  }

  if (!recipe || !facts) {
    return (
      <ScreenBackground className="items-center justify-center gap-3 p-6">
        <Text className="text-body text-muted-foreground">Recipe not found.</Text>
        <Button variant="outline" size="sm" onPress={() => openRoute('/recipes')}>
          Back to all recipes
        </Button>
      </ScreenBackground>
    );
  }

  const { kind, hasStats, have, total, ready, missing } = facts;

  return (
    <ScreenBackground>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerClassName="gap-4 p-4"
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 96 }}
      >
        {/* Header */}
        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="-ml-2 h-11 w-11 items-center justify-center rounded-lg"
          >
            <ArrowLeft size={20} className="text-muted-foreground" />
          </Pressable>
          {/* The recipe's own glyph (content), in the same tile its row wears. */}
          <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">
            <Text className="text-lg">{recipeGlyph(recipe.title, recipe.method)}</Text>
          </View>
          <Text numberOfLines={2} className="min-w-0 flex-1 font-heading text-display font-bold text-foreground">
            {recipe.title}
          </Text>
          {steps.length > 0 && (
            <Pressable
              onPress={() => openRoute(cookModeHref(recipe.id))}
              accessibilityRole="button"
              accessibilityLabel="Cook mode"
              className="h-11 w-11 items-center justify-center rounded-lg"
            >
              <Play size={18} className="text-primary" />
            </Pressable>
          )}
          <Pressable
            onPress={() => page.setEditing(true)}
            accessibilityRole="button"
            accessibilityLabel="Edit recipe"
            className="h-11 w-11 items-center justify-center rounded-lg"
          >
            <Pencil size={18} className="text-muted-foreground" />
          </Pressable>
          <Pressable
            onPress={() => void page.deleteRecipe()}
            accessibilityRole="button"
            accessibilityLabel="Delete recipe"
            className="h-11 w-11 items-center justify-center rounded-lg"
          >
            <Trash2 size={18} className="text-muted-foreground" />
          </Pressable>
        </View>

        {/* The recipe's picture, and the way to take, pick or remove one. */}
        <RecipePhoto recipe={recipe} canChange={page.photosOn} onChange={(path) => page.patchRecipe(recipe.id, { photo_path: path })} />

        {/* To try: a tagged idea, in the book; Keep drops the tag. */}
        {page.toTryOn && recipe.to_try && (
          <Card className="flex-row items-center gap-3 rounded-3xl px-4">
            <Text className="min-w-0 flex-1 text-sm text-muted-foreground">
              Tagged To try. Keep it once you like it, and the tag goes.
            </Text>
            <Pressable
              onPress={() => page.setToTry(false)}
              accessibilityRole="button"
              className="h-11 items-center justify-center rounded-lg bg-primary px-3.5"
            >
              <Text className="text-sm font-medium text-primary-foreground">Keep</Text>
            </Pressable>
          </Card>
        )}

        {/* Facts + fill bar: one v2 card. Meta words are plain text (pill
            shape means tappable, PC1); servings and times use Lucide. */}
        {(!!kind || hasStats || groceriesLinked) && (
          <Card className="gap-3 rounded-3xl px-4">
            {(!!kind || groceriesLinked) && (
              <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <Text className="text-caption text-muted-foreground">{kind}</Text>
                {ready ? (
                  <Text className="text-caption font-medium text-success">Can make now</Text>
                ) : groceriesLinked && total > 0 ? (
                  <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                    {have} of {total} have
                  </Text>
                ) : null}
              </View>
            )}
            {groceriesLinked && total > 0 && <ProgressBar value={have} total={total} className="h-[3px]" />}
            {hasStats && (
              <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
                {recipe.servings != null && (
                  <View className="flex-row items-center gap-1.5">
                    <Users size={13} className="text-muted-foreground" />
                    <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                      {recipe.servings} servings
                    </Text>
                  </View>
                )}
                {recipe.prep_minutes != null && (
                  <View className="flex-row items-center gap-1.5">
                    <Timer size={13} className="text-muted-foreground" />
                    <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                      {recipe.prep_minutes} min prep
                    </Text>
                  </View>
                )}
                {recipe.cook_minutes != null && (
                  <View className="flex-row items-center gap-1.5">
                    <Flame size={13} className="text-muted-foreground" />
                    <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                      {recipe.cook_minutes} min cook
                    </Text>
                  </View>
                )}
              </View>
            )}
            {missing > 0 &&
              // H5: one primary action per layer; Start cooking takes it when offered.
              (page.canStart ? (
                <Button variant="outline" onPress={page.openMissing} className="h-11 self-start">
                  <ShoppingCart size={14} className="text-foreground" />
                  <Text className="text-sm font-medium text-foreground">Add {missing} missing to groceries</Text>
                </Button>
              ) : (
                <Button onPress={page.openMissing} className="h-11 self-start">
                  <ShoppingCart size={14} className="text-primary-foreground" />
                  <Text className="text-sm font-medium text-primary-foreground">
                    Add {missing} missing to groceries
                  </Text>
                </Button>
              ))}
          </Card>
        )}

        <PerServing view={page.nutrition} />

        {page.canStart && (
          <Button onPress={page.startCooking} className="h-12 rounded-xl">
            <ChefHat size={16} className="text-primary-foreground" />
            <Text className="text-sm font-medium text-primary-foreground">Start cooking</Text>
          </Button>
        )}
        {cook && <LiveCookCard cook={cook} cooks={cooks} clockOn={clockOn} />}

        {steps.length > 0 && (
          <SegmentedControl
            options={[
              { value: 'ingredients', label: 'Ingredients' },
              { value: 'steps', label: `Steps · ${steps.length}` },
            ]}
            value={pane}
            onChange={page.setPane}
            accessibilityLabel="Recipe view"
          />
        )}

        {/* Ingredients: one list card with hairline rows (H4), not a card per row. */}
        {(pane === 'ingredients' || steps.length === 0) && (
        <View className="gap-2">
          <Text className="px-1 text-micro-label uppercase text-muted-foreground">Ingredients</Text>
          {ingredients.length === 0 ? (
            <Text className="px-1 text-sm text-muted-foreground">No ingredients yet. Edit the recipe to add some.</Text>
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
        </View>
        )}

        {/* With no steps the section still shows, saying what adding the method unlocks. */}
        {(pane === 'steps' || steps.length === 0) && (
          <RecipeSteps
            steps={steps}
            ingredients={ingredients}
            editor={page.stepEditor}
            cooking={!!cook}
            onOpenIngredient={page.editLine}
            currentStep={cook?.step ?? null}
            renderTimer={cooks.enabled ? (t, stepIndex, timerIndex) => <LiveStepTimerChip {...page.stepTimer(t, stepIndex, timerIndex)} /> : undefined}
          />
        )}

        {page.nutrition.canAdd && (
          <Pressable onPress={page.nutrition.openSheet} accessibilityRole="button" className="min-h-11 justify-center self-start">
            <Text className="text-sm font-medium text-primary underline">Add calories and protein</Text>
          </Pressable>
        )}

        {/* The way into To try: quiet, under the recipe; the card above takes it back out. */}
        {page.toTryOn && !recipe.to_try && (
          <Pressable
            onPress={() => page.setToTry(true)}
            accessibilityRole="button"
            className="min-h-11 justify-center self-start"
          >
            <Text className="text-sm font-medium text-primary underline">Tag as To try</Text>
          </Pressable>
        )}

        <RecipeFormSheet
          key={page.editing ? 'edit-open' : 'edit-closed'}
          open={page.editing}
          onOpenChange={page.setEditing}
          recipe={recipe}
          ingredients={ingredients}
          groupId={group.id}
          groceryItems={page.groceryItems}
          allIngredients={page.allIngredients}
          cuisineSuggestions={page.cuisineSuggestions}
          onSave={page.saveRecipe}
        />

        <AddMissingSheet {...page.missingSheet} />

        <IngredientQuickEditorSheet
          key={page.lineSheet.key}
          open={page.lineSheet.open}
          onOpenChange={(next) => {
            if (!next) page.lineSheet.close();
          }}
          {...page.lineSheet.form}
        />
      </ScrollView>
    </ScreenBackground>
  );
}

const LONG_PRESS_MS = 500;

// Redraws only when its own ingredient, match or toggle state changes (memoRow
// hands it stable stand-ins for the per-row callbacks).
const IngredientRow = memoRow(IngredientRowView);

function IngredientRowView({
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
  /** Long-press -> hold-menu -> Edit opens the quick-editor sheet. */
  onEdit: () => void;
}) {
  const amount = ingredientAmount(ingredient);

  const [holdMenuOpen, setHoldMenuOpen] = React.useState(false);
  const holdFill = useHoldFill(LONG_PRESS_MS);

  return (
    <View className="relative overflow-hidden">
      <HoldFillOverlay progress={holdFill.progress} />
      <View className="min-h-[55px] flex-row items-center gap-3 px-3 py-2.5">
        {/* The gesture zone covers the name/amount area only — the trailing
            status/add button stays a plain sibling Pressable so its own tap
            never has to fight the row's long-press gesture arbitration. */}
        <Pressable
          delayLongPress={LONG_PRESS_MS}
          onPressIn={holdFill.start}
          onPressOut={holdFill.stop}
          onLongPress={() => {
            haptics.commit();
            setHoldMenuOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Open actions for ${ingredient.name}`}
          className="min-w-0 flex-1 active:opacity-80"
        >
          <Text numberOfLines={1} className="text-sm text-foreground">
            {ingredient.name}
          </Text>
          <View className="mt-0.5 flex-row flex-wrap items-center gap-x-2.5 gap-y-0.5">
            {!!amount && (
              <Text className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {amount}
              </Text>
            )}
            {/* Display-only linked grocery (D6): plain meta, not a chip,
                since it is not a tap target (PC1). */}
            {ingredient.item_name && (
              <View className="min-w-0 shrink flex-row items-center gap-1">
                <ShoppingCart size={11} className="text-muted-foreground" />
                <Text numberOfLines={1} className="shrink text-xs text-muted-foreground">
                  {ingredient.item_name}
                </Text>
              </View>
            )}
          </View>
        </Pressable>

        {!groceriesLinked ? null : match ? (
          <Pressable
            onPress={() => onToggle(match)}
            accessibilityLabel="Flip between Have and Need"
            hitSlop={6}
            className={cn(
              'h-8 shrink-0 flex-row items-center gap-1 rounded-full border px-3',
              match.status === 'have' ? 'border-primary/40 bg-primary/10' : 'border-border bg-muted',
            )}
          >
            {match.status === 'have' ? (
              <Check size={13} className="text-primary" />
            ) : (
              <RotateCcw size={13} className="text-foreground" />
            )}
            <Text className={cn('text-xs font-medium', INGREDIENT_STATUS_META[match.status].className)}>
              {INGREDIENT_STATUS_META[match.status].label}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onAdd}
            accessibilityLabel="Add to shopping list"
            hitSlop={6}
            className="h-8 shrink-0 flex-row items-center gap-1 rounded-full border border-border bg-muted px-3"
          >
            <Plus size={13} className="text-muted-foreground" />
            <Text className="text-xs font-medium text-muted-foreground">Add to list</Text>
          </Pressable>
        )}
      </View>

      {/* Hold-menu (Hearth E1-E4) — long-press the row content to edit. */}
      <BottomSheet open={holdMenuOpen} onOpenChange={setHoldMenuOpen}>
        <Pressable
          onPress={() => {
            setHoldMenuOpen(false);
            onEdit();
          }}
          className="flex-row items-center gap-2 px-4 py-3"
        >
          <Pencil size={15} className="text-foreground" />
          <Text className="text-sm font-medium text-foreground">Edit</Text>
        </Pressable>
      </BottomSheet>
    </View>
  );
}

