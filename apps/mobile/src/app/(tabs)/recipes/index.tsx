// HOUP-93: native Recipes — all-recipes list. Faithful-but-focused port of
// apps/web/src/app/recipes/page.tsx: fuzzy search + cuisine/method/can-make-now
// filter pills + the shared create/edit sheet. Mirrors the Checklists list
// (HOUP-79).
//
// HOUP-153: "Scan a recipe" (camera + gallery) sends a photo through
// captureRecipeFromPhoto (read -> Gemini parse -> canonicalize -> draft
// recipe+ingredients+photo), then opens the same form sheet in review mode on
// the new draft. Drafts (draft=true) are hidden from the main list and
// surfaced via a small resume strip; Discard soft-deletes the draft + photo.
//
// HOUP-208: ScrollView (via SectionScreen) -> FlashList. This screen's list
// is flat (no group headers) but still gets FlashList + @homeup/ui's
// flattenGroups/groupFrameClass (a single unheaded group) to reproduce
// ListGroup's per-row frame — matching the HOUP-205/206 pattern. No longer
// uses the SectionScreen shell; the lede/drafts-strip/search/filters hoist
// into ListHeaderComponent, with ScreenBackground + safe-area padding applied
// directly (matching tasks/groceries/costs/appointments/checklists).
import * as React from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Plus, ChefHat, Camera, ImagePlus, WifiOff } from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  EmptyState,
  HeroLede,
  Card,
  ScreenBackground,
  SectionSearchBar,
  SegmentedControl,
  cn,
  ArriveView,
  ListSlice,
  flattenGroups,
  toast,
  useListCards,
  type SectionRow,
  useRowMenuSheet, SkeletonPage } from '@homeup/ui';
import {
  recipes$,
  recipeIngredients$,
  groceryItems$,
  useReconnectSync,
  useStoreHelpers,
  useStoreLoaded,
  useModules,
  useRecipeMatch,
  ingredientMatchKey,
  RECIPE_METHODS,
  methodMeta,
  recipeNoteFor,
  buildNeededGroceryItem,
  groceryStatusPatch,
  recipeCuisines,
  MOTION_DURATIONS_MS,
  type GroceryItem,
  type Recipe,
  type RecipeIngredient,
  splitRecipeList,
  dialog,
  pageReady,
} from '@homeup/core';
import { useFuzzySearch } from '@homeup/core/src/hooks/use-fuzzy-search';
import { recipeHaveStatusById, sameMembers } from '@homeup/core/src/modules/recipes/have-status';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { RecipeFormSheet } from '@/features/recipes/recipe-form-sheet';
import { ScanMatchSheet } from '@/features/recipes/scan-match-sheet';
import { RecipeRow } from '@/features/recipes/recipe-row';
import { captureRecipeFromPhoto, discardRecipeDraftPhoto, type CaptureSource } from '@/features/recipes/recipe-capture';
import { MealWeek } from '@/features/recipes/meal-week';
import { FirstSteps } from '@/components/first-steps';
import { useRows } from '@homeup/core';

export default function RecipesSectionScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { group, currentUserId, isOnline, loading: cacheLoading, memberProfiles, groupMembers } = useDataCache();
  const modules = useModules();
  // Meal plan: the "This week" tab (module-features.ts). ?tab=week opens it,
  // so Home's Tonight row lands on the week.
  const mealPlanOn = modules.feature('recipes.meal-plan');
  const tabParam = useLocalSearchParams<{ tab?: string }>().tab;
  const [tabPicked, setTabPicked] = React.useState<'all' | 'week'>(tabParam === 'week' ? 'week' : 'all');
  // A later ?tab=week (Home's row while this screen stays mounted) switches too.
  const [seenParam, setSeenParam] = React.useState(tabParam);
  if (tabParam !== seenParam) {
    setSeenParam(tabParam);
    if (tabParam === 'week') setTabPicked('week');
  }
  const tab = mealPlanOn ? tabPicked : 'all';
  // Modules: have/need, "Can make now" and grocery writes need recipes and
  // groceries (module-features.ts). Off means the shopping list isn't read at all.
  const groceriesLinked = modules.feature('recipes.groceries');

  const recs$ = recipes$(group?.id);
  const ings$ = recipeIngredients$(group?.id);
  const items$ = groceryItems$(groceriesLinked ? group?.id : undefined);
  useReconnectSync(recs$);
  useReconnectSync(ings$);
  useReconnectSync(items$);

  const { writeRow: writeRecipe, patchRow: patchRecipe, softDeleteRow: softDeleteRecipe } = useStoreHelpers(recs$, currentUserId);
  const { writeRow: writeIngredient, patchRow: patchIngredient, softDeleteRow: softDeleteIngredient } =
    useStoreHelpers(ings$, currentUserId);
  const { writeRow: writeGrocery, patchRow: patchGrocery } = useStoreHelpers(items$, currentUserId);
  // Recipes v2 R5: staples and taught names for the match step after a scan.
  const match = useRecipeMatch(group?.id, currentUserId);
  // useRecipeMatch hands a new set on each render; keep one while its members
  // stay the same, so the have/need map below is worked out only on a change.
  const [stableStaples, setStableStaples] = React.useState(match.staples);
  if (!sameMembers(stableStaples, match.staples)) setStableStaples(match.staples);
  const staples = groceriesLinked ? stableStaples : undefined;
  const storeLoaded = useStoreLoaded(...(groceriesLinked ? [recs$, ings$, items$] : [recs$, ings$]));

  const allRecipes = useRows(recs$);
  // The book (To try ideas included, tagged on their rows) and scanned drafts.
  const { recipes, drafts, toTry } = React.useMemo(() => splitRecipeList(allRecipes), [allRecipes]);
  const toTryOn = modules.server('recipes.to-try');
  // The To try chip narrows the list to the ideas; search and filters apply to either.
  const [toTryPicked, setToTryOnly] = React.useState(false);
  const toTryOnly = toTryOn && toTryPicked;
  const shown = toTryOnly ? toTry : recipes;
  const allIngredients = useRows(ings$);
  const groceryItems = useRows(items$);

  const ingredientsByRecipe = React.useMemo(() => {
    const m = new Map<string, RecipeIngredient[]>();
    for (const ing of allIngredients) {
      const arr = m.get(ing.recipe_id) ?? [];
      arr.push(ing);
      m.set(ing.recipe_id, arr);
    }
    return m;
  }, [allIngredients]);

  // Each recipe's have/need numbers, worked out once per change for the rows,
  // the "Can make now" filter and the Hero count (recipeHaveCount and canBeMade
  // in one pass, against one index of the grocery list).
  const haveById = React.useMemo(
    () => recipeHaveStatusById([...recipes.map((r) => r.id), ...toTry.map((r) => r.id)], ingredientsByRecipe, groceryItems, staples),
    [recipes, toTry, ingredientsByRecipe, groceryItems, staples]
  );

  // Cuisine filter options — union across all recipes.
  const cuisineOptions = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of shown) for (const c of recipeCuisines(r)) set.add(c);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [shown]);

  const [search, setSearch] = React.useState('');
  const [selectedCuisines, setSelectedCuisines] = React.useState<Set<string>>(new Set());
  const [selectedMethods, setSelectedMethods] = React.useState<Set<string>>(new Set());
  const [canMakeOnlyPicked, setCanMakeOnly] = React.useState(false);
  const canMakeOnly = groceriesLinked && canMakeOnlyPicked;
  // null = closed; {} = "New recipe"; {recipe} = draft review.
  const [sheetState, setSheetState] = React.useState<{ recipe?: Recipe } | null>(null);
  // The scanned draft whose match step is open; the review sheet follows it.
  const [matchFor, setMatchFor] = React.useState<Recipe | null>(null);
  const [matchOpen, setMatchOpen] = React.useState(false);
  // HOUP-191: `open` is tracked separately from `sheetState` — the sheet is
  // keyed on `sheetState`, so clearing it in the same tick as closing would
  // remount the sheet mid-close and skip the 250ms exit animation entirely.
  const [sheetOpen, setSheetOpen] = React.useState(false);
  // ?new=<nonce> (the /recipes/new link) opens the New recipe sheet over this
  // list, also when the screen is already mounted.
  const newParam = useLocalSearchParams<{ new?: string }>().new;
  const [seenNew, setSeenNew] = React.useState<string | undefined>(undefined);
  if (newParam && newParam !== seenNew) {
    setSeenNew(newParam);
    setSheetState({});
    setSheetOpen(true);
  }
  const [scanning, setScanning] = React.useState(false);

  const searched = useFuzzySearch(shown, search, ['title']);

  const filtered = React.useMemo(
    () =>
      searched.filter((r) => {
        if (selectedCuisines.size && !recipeCuisines(r).some((c) => selectedCuisines.has(c))) return false;
        // Unset method filters as "other".
        if (selectedMethods.size && !selectedMethods.has(r.method ?? 'other')) return false;
        if (canMakeOnly && !(haveById.get(r.id)?.canMake ?? false)) return false;
        return true;
      }),
    [searched, selectedCuisines, selectedMethods, canMakeOnly, haveById]
  );

  // Hearth v2 (Pulse): the Hero caption's "can make now" fragment, from the
  // same canBeMade check the rows and the filter pill already run.
  const canMakeCount = React.useMemo(
    () =>
      groceriesLinked
        ? recipes.filter((r) => haveById.get(r.id)?.canMake).length
        : 0,
    [groceriesLinked, recipes, haveById]
  );

  // HOUP-208: this list has no group headers, but still flattens through the
  // shared helper (a single unheaded group) to get ListGroup-equivalent row
  // positions (`pos`) for `groupFrameClass` — the HOUP-205/206 pattern.
  const flatData = React.useMemo<SectionRow<Recipe>[]>(
    () => flattenGroups<Recipe>([{ rows: filtered }], (r) => r.id),
    [filtered]
  );
  // Each row's card, so the list moves as one card in the page's arrive (HOUP-783).
  const cards = useListCards(flatData);

  const toggleIn = (set: Set<string>, setter: (s: Set<string>) => void, value: string) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    setter(next);
  };

  const openNew = () => { setSheetState({}); setSheetOpen(true); };
  const openReview = (recipe: Recipe) => { setSheetState({ recipe }); setSheetOpen(true); };
  const closeSheet = () => {
    setSheetOpen(false);
    setTimeout(() => setSheetState(null), MOTION_DURATIONS_MS.exit);
  };

  // Persist a newly-created recipe + its ingredients, then jump straight to it
  // (mirrors the standalone new/page.tsx route's post-save navigation).
  const saveNewRecipe = (recipe: Recipe, ingredients: RecipeIngredient[]) => {
    writeRecipe(recipe);
    ingredients.forEach(writeIngredient);
    router.push(`/recipes/${recipe.id}` as Href);
  };

  // Persist edits to an existing recipe — a draft-review Save (flips `draft`
  // to false, HOUP-153), soft-deleting ingredient rows the form dropped.
  const saveEdit = (edited: Recipe, editedIngredients: RecipeIngredient[]) => {
    const wasDraft = allRecipes.find((r) => r.id === edited.id)?.draft === true;
    writeRecipe(edited);
    // A scanned draft leaves the drafts strip on Save: say where it went.
    if (wasDraft && !edited.draft) {
      toast.success(`Saved ${edited.title.trim() || 'recipe'} to Recipes`, {
        action: { label: 'Open', onPress: () => router.push(`/recipes/${edited.id}` as Href) },
      });
    }
    const prevIngredients = ingredientsByRecipe.get(edited.id) ?? [];
    const keptIds = new Set(editedIngredients.map((i) => i.id));
    editedIngredients.forEach(writeIngredient);
    for (const prev of prevIngredients) {
      if (!keptIds.has(prev.id)) softDeleteIngredient(prev.id);
    }
  };

  // The row's hold menu (Hearth §13.7), as web's right-click menu: open, the To try tag, delete.
  const rowMenu = useRowMenuSheet();
  const deleteRecipe = async (recipe: Recipe) => {
    const confirmed = await dialog.confirm({
      title: `Delete "${recipe.title}"?`,
      message: 'This removes the recipe and its ingredients.',
      destructive: true,
    });
    if (!confirmed) return;
    for (const ing of ingredientsByRecipe.get(recipe.id) ?? []) softDeleteIngredient(ing.id);
    softDeleteRecipe(recipe.id);
  };
  const openRowMenu = (recipe: Recipe) =>
    rowMenu.open({
      title: recipe.title,
      kind: 'Recipe',
      actions: [
        { id: 'open', label: 'Open', group: 'open', icon: 'open', run: () => router.push(`/recipes/${recipe.id}` as Href) },
        toTryOn && {
          id: 'to-try',
          label: recipe.to_try ? 'Remove To try tag' : 'Tag as To try',
          group: 'edit',
          icon: 'move',
          run: () => patchRecipe(recipe.id, { to_try: !recipe.to_try }),
        },
        { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', danger: true, run: () => void deleteRecipe(recipe) },
      ],
    });

  // Discard a draft: soft-delete the recipe + its ingredients and remove the
  // linked source photo. Leaving/closing the sheet without Discard or Save
  // keeps the draft (resumable from the strip below).
  const handleDiscard = async (recipe: Recipe) => {
    for (const ing of ingredientsByRecipe.get(recipe.id) ?? []) softDeleteIngredient(ing.id);
    softDeleteRecipe(recipe.id);
    try {
      await discardRecipeDraftPhoto(getCurrentSupabaseClient(), recipe.id);
    } catch {
      // Best-effort: the recipe/ingredients are already tombstoned either way.
    }
  };

  // ── HOUP-231: draft-review row states — Accept/quick-editor write straight
  //    to the live store (see RecipeFormSheet's onPatchIngredient etc.), same
  //    as the recipe detail screen's per-row quick-editor. ──────────────────
  const toggleGroceryItemStatus = (match: GroceryItem) => {
    patchGrocery(match.id, groceryStatusPatch(match.status === 'have' ? 'needed' : 'have'));
  };

  const createGroceryItemForIngredient = (
    ingredient: RecipeIngredient,
    input: { name: string; quantity: number | null; unit: string | null; status: GroceryItem['status'] },
  ) => {
    const recipe = sheetState?.recipe;
    if (!group?.id || !recipe) return;
    const trimmedName = input.name.trim();
    if (!trimmedName) return;
    writeGrocery(
      buildNeededGroceryItem({
        groupId: group.id,
        name: trimmedName,
        recipeNote: recipeNoteFor(ingredient, recipe.title),
        recipeSourceId: recipe.id,
        createdBy: currentUserId ?? null,
        quantity: input.quantity,
        unit: input.unit,
        status: input.status,
      }),
    );
    patchIngredient(ingredient.id, { item_name: trimmedName });
  };

  // ── Recipes v2 R5: the match step's writes ─────────────────────────────────
  const sameItem = (ingredient: RecipeIngredient, itemName: string) => {
    match.remember(ingredientMatchKey(ingredient), itemName);
    patchIngredient(ingredient.id, { item_name: itemName });
  };
  const ownItem = (ingredient: RecipeIngredient) => {
    const key = ingredientMatchKey(ingredient);
    match.remember(key, key);
  };
  const addScannedToList = (ingredient: RecipeIngredient, name: string) => {
    if (!group?.id || !matchFor) return;
    writeGrocery(
      buildNeededGroceryItem({
        groupId: group.id,
        name,
        recipeNote: recipeNoteFor(ingredient, matchFor.title),
        recipeSourceId: matchFor.id,
        createdBy: currentUserId ?? null,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
      }),
    );
    if (ingredient.item_name !== name) patchIngredient(ingredient.id, { item_name: name });
  };
  // The review sheet rises once the match sheet has slid away.
  const finishMatch = () => {
    const recipe = matchFor;
    setMatchOpen(false);
    setTimeout(() => {
      setMatchFor(null);
      if (recipe) openReview(recipe);
    }, MOTION_DURATIONS_MS.exit);
  };

  const handleScan = async (source: CaptureSource) => {
    if (!group || !isOnline || scanning) return;
    setScanning(true);
    try {
      const result = await captureRecipeFromPhoto({
        supabase: getCurrentSupabaseClient(),
        groupId: group.id,
        createdBy: currentUserId ?? null,
        source,
        groceryItems,
        existingIngredients: allIngredients,
        staples: match.staples,
        aliases: match.aliases,
        withSteps: modules.server('recipes.steps'),
      });
      if (!result) return; // user cancelled the picker
      writeRecipe(result.recipe);
      result.ingredients.forEach(writeIngredient);
      // The match step first, while Groceries is linked: it shows what the
      // scan matched and asks about the doubtful ones.
      if (groceriesLinked && result.ingredients.length > 0) {
        setMatchFor(result.recipe);
        setMatchOpen(true);
      } else openReview(result.recipe);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not scan that photo.');
      openNew();
    } finally {
      setScanning(false);
    }
  };

  if (cacheLoading || !pageReady(storeLoaded, recipes)) {
    return (
      <>
        <SkeletonPage />
        {rowMenu.sheet}
      </>
    );
  }

  if (!group) {
    return <NoGroupScreen />;
  }

  const hasFilters = selectedCuisines.size > 0 || selectedMethods.size > 0 || canMakeOnly;

  const tabs = mealPlanOn ? (
    <SegmentedControl
      options={[
        { value: 'all', label: 'All recipes' },
        { value: 'week', label: 'This week' },
      ]}
      value={tab}
      onChange={setTabPicked}
      accessibilityLabel="Recipes view"
    />
  ) : null;

  if (tab === 'week') {
    return (
      <ScreenBackground>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 96, gap: 16 }}
          keyboardShouldPersistTaps="handled"
        >
          <Text numberOfLines={1} className="text-micro-label uppercase text-muted-foreground">
            Recipes
          </Text>
          {tabs}
          <MealWeek
            groupId={group.id}
            currentUserId={currentUserId ?? null}
            isOnline={isOnline}
            memberProfiles={memberProfiles}
            memberIds={groupMembers.map((m) => m.user_id)}
          />
        </ScrollView>
      </ScreenBackground>
    );
  }

  const listHeader = (
    <View className="gap-4 pb-4">
      {/* H1: one lede. Hearth v2 (Pulse): the recipe count is a Hero number
          under the section's glow; scan/gallery/new sit on the label row
          above it (§11 section screen head). Rows never restate it. */}
      {/* The page's chrome rows are blocks too, so they move with the page's arrive (HOUP-783). */}
      <ArriveView className="flex-row items-center justify-between gap-3">
        <Text numberOfLines={1} className="shrink text-micro-label uppercase text-muted-foreground">
          Recipes
        </Text>
        <View className="shrink-0 flex-row items-center gap-1.5">
          {!isOnline && (
            <View className="flex-row items-center gap-1 pr-0.5">
              <WifiOff size={12} className="shrink-0 text-muted-foreground" />
              <Text className="text-xs text-muted-foreground">Requires connection</Text>
            </View>
          )}
          {/* HOUP-231: scan/gallery stay visible while the list is empty (web
              parity). They no longer compete with the empty state's CTA because
              that one's `secondaryAction` renders as a text link, not a button —
              so Hearth §11's one-CTA rule still holds. */}
          <Button
            variant="outline"
            size="sm"
            onPress={() => void handleScan('camera')}
            disabled={scanning || !isOnline}
            accessibilityLabel="Scan a recipe with the camera"
          >
            {scanning ? <ActivityIndicator size="small" /> : <Camera size={14} className="text-foreground" />}
            <Text className="text-sm font-medium text-foreground">Scan a recipe</Text>
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            onPress={() => void handleScan('library')}
            disabled={scanning || !isOnline}
            accessibilityLabel="Scan a recipe from a photo in your gallery"
          >
            <ImagePlus size={14} className="text-foreground" />
          </Button>
          <Button size="sm" onPress={openNew}>
            <Plus size={14} className="text-primary-foreground" />
            <Text className="text-sm font-medium text-primary-foreground">New</Text>
          </Button>
        </View>
      </ArriveView>
      {tabs && <ArriveView>{tabs}</ArriveView>}
      <HeroLede
        value={recipes.length}
        label={recipes.length === 1 ? 'recipe' : 'recipes'}
        caption={canMakeCount > 0 ? `${canMakeCount} can make now` : undefined}
      />

      {/* Drafts resume strip. H2: a neutral v2 card, not a status-tinted
          callout; the chips open in place, so they stay neutral (PC5). */}
      {drafts.length > 0 && (
        <Card className="gap-2.5 rounded-3xl px-4">
          <Text className="text-micro-label uppercase text-muted-foreground">
            Scanned drafts <Text style={{ fontVariant: ['tabular-nums'] }}>{drafts.length}</Text>
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {drafts.map((d) => (
              <Pressable
                key={d.id}
                onPress={() => openReview(d)}
                accessibilityRole="button"
                hitSlop={8}
                className="h-7 justify-center rounded-full border border-border bg-muted px-3"
              >
                <Text className="text-xs font-medium text-foreground">{d.title || 'Untitled scan'}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      )}

      {shown.length > 0 && (
        <SectionSearchBar value={search} onChange={setSearch} placeholder="Search recipes…" />
      )}

      {/* Filters: chips are chrome, so words only, no method emoji (the
          emoji is a recipe's own glyph, shown on its row). Active = coral (H2). */}
      {(recipes.length > 0 || toTry.length > 0) && (
        <ArriveView className="flex-row flex-wrap items-center gap-2">
          {/* To try: a filter for the tagged ideas, with a count. */}
          {toTryOn && (
            <Pressable
              onPress={() => setToTryOnly((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ selected: toTryOnly }}
              hitSlop={8}
              className={cn(
                'h-7 justify-center rounded-full border px-3',
                toTryOnly ? 'border-primary bg-primary/15' : 'border-border bg-muted',
              )}
            >
              <Text className={cn('text-xs font-medium', toTryOnly ? 'text-primary' : 'text-muted-foreground')}>
                To try <Text style={{ fontVariant: ['tabular-nums'] }}>{toTry.length}</Text>
              </Text>
            </Pressable>
          )}
          {groceriesLinked && (
            <Pressable
              onPress={() => setCanMakeOnly((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ selected: canMakeOnly }}
              hitSlop={8}
              className={cn(
                'h-7 justify-center rounded-full border px-3',
                canMakeOnly ? 'border-primary bg-primary/15' : 'border-border bg-muted',
              )}
            >
              <Text className={cn('text-xs font-medium', canMakeOnly ? 'text-primary' : 'text-muted-foreground')}>
                Can make now
              </Text>
            </Pressable>
          )}
          {RECIPE_METHODS.map((m) => {
            const active = selectedMethods.has(m);
            return (
              <Pressable
                key={m}
                onPress={() => toggleIn(selectedMethods, setSelectedMethods, m)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                hitSlop={8}
                className={cn(
                  'h-7 justify-center rounded-full border px-3',
                  active ? 'border-primary bg-primary/15' : 'border-border bg-muted',
                )}
              >
                <Text className={cn('text-xs font-medium', active ? 'text-primary' : 'text-muted-foreground')}>
                  {methodMeta(m).label}
                </Text>
              </Pressable>
            );
          })}
          {cuisineOptions.map((c) => {
            const active = selectedCuisines.has(c);
            return (
              <Pressable
                key={c}
                onPress={() => toggleIn(selectedCuisines, setSelectedCuisines, c)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                hitSlop={8}
                className={cn(
                  'h-7 justify-center rounded-full border px-3',
                  active ? 'border-primary bg-primary/15' : 'border-border bg-muted',
                )}
              >
                <Text
                  className={cn('text-xs font-medium capitalize', active ? 'text-primary' : 'text-muted-foreground')}
                >
                  {c}
                </Text>
              </Pressable>
            );
          })}
        </ArriveView>
      )}

      {/* HOUP-231: web always shows a "New recipe" path from the empty state
          too. The header's Scan/gallery/New buttons stay visible here (matching
          web) — `secondaryAction` renders as a text link, not a second button,
          so Hearth §11's "one CTA" still holds. Kept as two `&&` blocks rather
          than main's ternary chain: under HOUP-208 the rows come from the
          FlashList below, so this header only ever renders the empty and
          no-match states, never the list itself. */}
      {!toTryOnly && recipes.length === 0 && (
        <EmptyState
          icon={ChefHat}
          title="No recipes yet"
          description={
            groceriesLinked
              ? 'Scan a photo or create one to track its ingredients against your groceries.'
              : 'Scan a photo or create one.'
          }
        >
          <FirstSteps
            moduleId="recipes"
            add={{ label: scanning ? 'Scanning…' : 'Scan a recipe', meta: 'From a photo of a page or a card', icon: Camera, onPress: () => void handleScan('camera'), disabled: scanning || !isOnline }}
          />
        </EmptyState>
      )}
      {toTryOnly && toTry.length === 0 && (
        <Text className="px-1 py-8 text-center text-sm text-muted-foreground">
          Nothing to try yet. Ask the Assistant to save a recipe you want to try, or open a recipe and tap Tag as To try.
        </Text>
      )}
      {shown.length > 0 && filtered.length === 0 && (
        <Text className="px-1 py-8 text-center text-sm text-muted-foreground">
          {hasFilters || search.trim() ? 'No recipes match your filters.' : 'No recipes yet.'}
        </Text>
      )}
    </View>
  );

  // This screen's single flattened group never produces a 'group-header' row
  // (flattenGroups only emits one when a `header` is passed), but the shared
  // SectionRow<T> type still carries that variant — narrow it away here.
  // Rows get their numbers from haveById and the profiles from here, so
  // RecipeRow (memoRow) redraws only the rows whose recipe or numbers changed.
  const renderItem: ListRenderItem<SectionRow<Recipe>> = ({ item: row }) => {
    if (row.kind === 'group-header') return null;
    return (
      <ListSlice card={cards.get(row.id) ?? row.id} pos={row.pos}>
        <RecipeRow
          recipe={row.item}
          status={haveById.get(row.item.id)}
          groceriesLinked={groceriesLinked}
          memberProfiles={memberProfiles}
          onPress={() => router.push(`/recipes/${row.item.id}` as Href)}
          onLongPress={() => openRowMenu(row.item)}
        />
      </ListSlice>
    );
  };

  return (
    <ScreenBackground>
      <FlashList
        data={flatData}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 96,
        }}
      />

      <RecipeFormSheet
        key={sheetState ? (sheetState.recipe?.id ?? 'new') : 'closed'}
        open={sheetOpen}
        onOpenChange={(next) => {
          if (!next) closeSheet();
        }}
        recipe={sheetState?.recipe}
        ingredients={sheetState?.recipe ? ingredientsByRecipe.get(sheetState.recipe.id) ?? [] : undefined}
        groupId={group.id}
        groceryItems={groceryItems}
        allIngredients={allIngredients}
        cuisineSuggestions={cuisineOptions}
        onSave={sheetState?.recipe ? saveEdit : saveNewRecipe}
        onDiscard={sheetState?.recipe?.draft ? handleDiscard : undefined}
        onPatchIngredient={sheetState?.recipe?.draft ? patchIngredient : undefined}
        onRemoveIngredientRow={sheetState?.recipe?.draft ? softDeleteIngredient : undefined}
        onToggleGroceryItemStatus={sheetState?.recipe?.draft && groceriesLinked ? toggleGroceryItemStatus : undefined}
        onCreateGroceryItemForIngredient={sheetState?.recipe?.draft && groceriesLinked ? createGroceryItemForIngredient : undefined}
        staples={match.staples}
        aliases={match.aliases}
        onRemember={sheetState?.recipe?.draft && groceriesLinked ? match.remember : undefined}
      />

      {matchFor && (
        <ScanMatchSheet
          open={matchOpen}
          onDone={finishMatch}
          ingredients={ingredientsByRecipe.get(matchFor.id) ?? []}
          groceryItems={groceryItems}
          allIngredients={allIngredients}
          context={match.context}
          canRemember={match.canRemember}
          staplesShown={match.staplesShown}
          onSame={sameItem}
          onNew={ownItem}
          onSetStaple={match.setStaple}
          onAddToList={addScannedToList}
        />
      )}
    </ScreenBackground>
  );
}
