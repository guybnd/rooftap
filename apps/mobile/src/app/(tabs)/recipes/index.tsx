// Recipes: the household's recipe book. The list, its filters, the scan and the
// sheets it opens are core's useRecipesPage; this file is the phone layout, the
// row menu and the "This week" tab.
// Web twin: apps/web/src/app/recipes/page.tsx.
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
  useListCards,
  type SectionRow,
  useRowMenuSheet,
  SkeletonPage,
} from '@homeup/ui';
import { useModules, MOTION_DURATIONS_MS, type Recipe, pageReady, useRecipesPage } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { api } from '@/lib/api-client';
import { RecipeFormSheet } from '@/features/recipes/recipe-form-sheet';
import { ScanMatchSheet } from '@/features/recipes/scan-match-sheet';
import { RecipeRow } from '@/features/recipes/recipe-row';
import { pickRecipePhoto, type PhotoSource } from '@/features/recipes/pick-recipe-photo';
import { MealWeek } from '@/features/recipes/meal-week';
import { FirstSteps } from '@/components/first-steps';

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
  const openRecipe = (id: string) => router.push(`/recipes/${id}` as Href);
  const page = useRecipesPage({ groupId: group?.id, currentUserId, isOnline, api, openRecipe, exitMs: MOTION_DURATIONS_MS.exit });
  const { recipes, drafts, toTry, shown, filtered, haveById, groceriesLinked, toTryOnly, canMakeCount, search, scanning, openNew, openReview } = page;
  const scanFrom = (source: PhotoSource) => void page.scan(() => pickRecipePhoto(source));

  // ?new=<nonce> (the /recipes/new link) opens the New recipe sheet over this
  // list, also when the screen is already mounted.
  const newParam = useLocalSearchParams<{ new?: string }>().new;
  const openNewSheet = React.useRef(openNew);
  React.useEffect(() => {
    if (newParam) openNewSheet.current();
  }, [newParam]);

  // HOUP-208: this list has no group headers, but still flattens through the
  // shared helper (a single unheaded group) to get ListGroup-equivalent row
  // positions (`pos`) for `groupFrameClass` — the HOUP-205/206 pattern.
  const flatData = React.useMemo<SectionRow<Recipe>[]>(
    () => flattenGroups<Recipe>([{ rows: filtered }], (r) => r.id),
    [filtered]
  );
  // Each row's card, so the list moves as one card in the page's arrive (HOUP-783).
  const cards = useListCards(flatData);

  // The row's hold menu (Hearth §13.7), as web's right-click menu: open, the To try tag, delete.
  const rowMenu = useRowMenuSheet();
  const openRowMenu = (recipe: Recipe) =>
    rowMenu.open({
      title: recipe.title,
      kind: 'Recipe',
      actions: [
        { id: 'open', label: 'Open', group: 'open', icon: 'open', run: () => openRecipe(recipe.id) },
        page.toTryOn && {
          id: 'to-try',
          label: recipe.to_try ? 'Remove To try tag' : 'Tag as To try',
          group: 'edit',
          icon: 'move',
          run: () => page.toggleToTryTag(recipe),
        },
        { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', danger: true, run: () => void page.confirmRemoveRecipe(recipe) },
      ],
    });

  if (cacheLoading || !pageReady(page.loaded, recipes)) {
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
            onPress={() => scanFrom('camera')}
            disabled={scanning || !isOnline}
            accessibilityLabel="Scan a recipe with the camera"
          >
            {scanning ? <ActivityIndicator size="small" /> : <Camera size={14} className="text-foreground" />}
            <Text className="text-sm font-medium text-foreground">Scan a recipe</Text>
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            onPress={() => scanFrom('library')}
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
        <SectionSearchBar value={search} onChange={page.setSearch} placeholder="Search recipes…" />
      )}

      {/* Filters. Active = coral (H2). */}
      {page.chips.length > 0 && (
        <ArriveView className="flex-row flex-wrap items-center gap-2">
          {page.chips.map((chip) => (
            <Pressable
              key={chip.id}
              onPress={chip.toggle}
              accessibilityRole="button"
              accessibilityState={{ selected: chip.on }}
              hitSlop={8}
              className={cn('h-7 justify-center rounded-full border px-3', chip.on ? 'border-primary bg-primary/15' : 'border-border bg-muted')}
            >
              <Text className={cn('text-xs font-medium', chip.on ? 'text-primary' : 'text-muted-foreground')}>
                {chip.label}
                {chip.count != null && <Text style={{ fontVariant: ['tabular-nums'] }}> {chip.count}</Text>}
              </Text>
            </Pressable>
          ))}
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
            add={{ label: scanning ? 'Scanning…' : 'Scan a recipe', meta: 'From a photo of a page or a card', icon: Camera, onPress: () => scanFrom('camera'), disabled: scanning || !isOnline }}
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
          {page.narrowed ? 'No recipes match your filters.' : 'No recipes yet.'}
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
          onPress={() => openRecipe(row.item.id)}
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
        key={page.sheet.key}
        open={page.sheet.open}
        onOpenChange={(next) => {
          if (!next) page.sheet.close();
        }}
        groupId={group.id}
        {...page.sheet.form}
      />

      {page.matchSheet && <ScanMatchSheet {...page.matchSheet} />}
    </ScreenBackground>
  );
}
