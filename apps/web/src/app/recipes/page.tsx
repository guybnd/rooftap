'use client';

// Recipes: the household's recipe book. The list, its filters, the scan and the
// sheets it opens are core's useRecipesPage; this file is the web layout, the
// file inputs and the "This week" tab's address.
// Native twin: apps/mobile/src/app/(tabs)/recipes/index.tsx.

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, ChefHat, Camera, ImagePlus, Loader2 } from "@/components/ui/icons";
import { useDataCache } from '@/lib/data-cache';
import { useModules, pageReady, useRecipesPage } from '@homeup/core';
import { api } from '@/lib/api-client';
import { readRecipePhoto } from '@/lib/recipe-photo';
import { PageHead } from '@/components/ui/page-head';
import { SectionSearchBar } from '@/components/section-search-bar';
import { RecipeFormSheet } from './recipe-form-sheet';
import { ScanMatchSheet } from './scan-match-sheet';
import { RecipeRow } from './recipe-row';
import { OfflineHint } from '@/components/offline-hint';
import { cn } from '@/lib/utils';
import { useWideLayout } from '@/lib/desktop-layout';
import { WideList } from '@/components/wide-list';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { MealWeek } from './meal-week';
import { FirstSteps } from '@/components/first-steps';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonPage } from "@/components/ui/skeleton";

export default function RecipesPage() {
  const { group, currentUserId, isOnline, loading: cacheLoading, memberProfiles, groupMembers } = useDataCache();
  const modules = useModules();
  const router = useRouter();
  // Meal plan: the "This week" tab (module-features.ts). ?tab=week opens it,
  // so Home's Tonight row lands on the week.
  const mealPlanOn = modules.feature('recipes.meal-plan');
  const [tabPicked, setTabPicked] = useState<'all' | 'week'>('all');
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'week') setTabPicked('week');
  }, []);
  const tab = mealPlanOn ? tabPicked : 'all';
  const pickTab = (next: 'all' | 'week') => {
    setTabPicked(next);
    const url = new URL(window.location.href);
    if (next === 'week') url.searchParams.set('tab', 'week');
    else url.searchParams.delete('tab');
    window.history.replaceState(window.history.state, '', url);
  };
  const page = useRecipesPage({
    groupId: group?.id,
    currentUserId,
    isOnline,
    api,
    openRecipe: (id) => router.push(`/recipes/${id}`),
  });
  const { recipes, drafts, toTry, shown, filtered, groceriesLinked, toTryOnly, canMakeCount, search, scanning, openNew, openReview } = page;

  const wide = useWideLayout();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanFile = (file: File | undefined) => {
    if (file) void page.scan(() => readRecipePhoto(file));
  };

  // ?new=1 (the /recipes/new link) opens the New recipe sheet over this list.
  const openNewSheet = useRef(openNew);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('new') !== '1') return;
    openNewSheet.current();
    url.searchParams.delete('new');
    window.history.replaceState(window.history.state, '', url);
  }, []);

  if (cacheLoading || !pageReady(page.loaded, recipes)) return <SkeletonPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  const tabs = mealPlanOn && (
    <SegmentedControl
      options={[
        { value: 'all', label: 'All recipes' },
        { value: 'week', label: 'This week' },
      ]}
      value={tab}
      onChange={pickTab}
      ariaLabel="Recipes view"
      className="w-full max-w-xs"
    />
  );

  if (tab === 'week') {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6 pb-24">
        <MealWeek
          above={tabs}
          groupId={group.id}
          currentUserId={currentUserId ?? null}
          isOnline={isOnline}
          memberProfiles={memberProfiles}
          memberIds={groupMembers.map((m) => m.user_id)}
        />
      </div>
    );
  }

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      {/* Hearth v2 (Pulse, H1): the recipe count is the page's Hero lede;
          Scan + New recipe sit beside it. Mirrors mobile's grammar. */}
      <PageHead
        above={tabs}
        value={recipes.length}
        label={recipes.length === 1 ? 'recipe' : 'recipes'}
        caption={canMakeCount > 0 ? `${canMakeCount} can make now` : undefined}
        actions={
          <>
            {!isOnline && <OfflineHint />}
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={scanning || !isOnline}
              aria-label="Scan a recipe with the camera"
              title={isOnline ? 'Scan a recipe with the camera' : 'Scan a recipe with the camera (requires connection)'}
              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-muted px-3 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
            >
              {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              Scan a recipe
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={scanning || !isOnline}
              aria-label="Scan a recipe from a photo in your gallery"
              title={isOnline ? 'Scan a recipe from your gallery' : 'Scan a recipe from your gallery (requires connection)'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-muted text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
            >
              <ImagePlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={openNew}
              aria-label="New recipe"
              className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus className="h-4 w-4" />
              {/* The short name leaves the number its room on the folded bar, as on the phone. */}
              <span>
                New<span className="hidden md:inline"> recipe</span>
              </span>
            </button>
          </>
        }
      />

      {/* Drafts resume strip. H2: a neutral v2 card, not a status-tinted
          callout; the chips open in place, so they stay neutral (PC5). */}
      {drafts.length > 0 && (
        <div className="rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)]">
          <p className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Scanned drafts <span className="tabular-nums">{drafts.length}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {drafts.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => openReview(d)}
                className={cn(CHIP, 'border-border bg-muted text-foreground hover:bg-accent')}
              >
                {d.title || 'Untitled scan'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search */}
      {shown.length > 0 && (
        <SectionSearchBar value={search} onChange={page.setSearch} placeholder="Search recipes…" className="max-w-none" />
      )}

      {/* Filters. Active = coral (H2). */}
      {page.chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {page.chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={chip.on}
              onClick={chip.toggle}
              className={cn(CHIP, chip.on ? CHIP_ON : CHIP_OFF)}
            >
              {chip.label}
              {chip.count != null && <span className="ml-1 tabular-nums">{chip.count}</span>}
            </button>
          ))}
        </div>
      )}

      {/* List */}
      {toTryOnly && toTry.length === 0 ? (
        <p className="px-1 py-8 text-center text-sm text-muted-foreground">
          Nothing to try yet. Ask the Assistant to save a recipe you want to try, or open a recipe and choose Tag as To try.
        </p>
      ) : !toTryOnly && recipes.length === 0 ? (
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
            add={{ label: scanning ? 'Scanning…' : 'Scan a recipe', meta: 'From a photo of a page or a card', icon: Camera, onClick: () => cameraInputRef.current?.click(), disabled: scanning || !isOnline }}
          />
        </EmptyState>
      ) : filtered.length === 0 ? (
        <p className="px-1 py-8 text-center text-sm text-muted-foreground">
          {page.narrowed ? 'No recipes match your filters.' : 'No recipes yet.'}
        </p>
      ) : (
        <WideList>
          {filtered.map((r) => (
            <RecipeRow
              key={r.id}
              recipe={r}
              status={page.haveById.get(r.id)}
              groceriesLinked={groceriesLinked}
              onEdit={() => openReview(r)}
              onDelete={() => void page.confirmRemoveRecipe(r)}
              onToggleToTry={page.toTryOn ? () => page.toggleToTryTag(r) : undefined}
            />
          ))}
        </WideList>
      )}

      <RecipeFormSheet key={page.sheet.key} isOpen={page.sheet.open} onClose={page.sheet.close} groupId={group.id} {...page.sheet.form} />

      {page.matchSheet && <ScanMatchSheet {...page.matchSheet} />}

      {/* Hidden file inputs for "Scan a recipe" — camera uses the rear camera on mobile. */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => { scanFile(e.target.files?.[0]); e.target.value = ''; }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => { scanFile(e.target.files?.[0]); e.target.value = ''; }}
      />
    </div>
  );
}

// Filter + draft chips: ~28px visual, padded to a 44px hit target (PC3).
const CHIP =
  "relative inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium transition-colors after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']";
const CHIP_ON = 'border-primary bg-primary/15 text-primary';
const CHIP_OFF = 'border-border bg-muted text-muted-foreground hover:text-foreground';
