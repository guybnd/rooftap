'use client';

// The Recipes list row, shared by the Recipes page and the capture sheet's
// search results (so a recipe hit is the same line item, not a lookalike).
// Moved from apps/web/src/app/recipes/page.tsx.
// Native twin: apps/mobile/src/features/recipes/recipe-row.tsx.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  methodMeta, recipeGlyph,
  recipeHaveCount,
  canBeMade,
  recipeCuisines,
  recipeAddedBy,
  useRecipePhotoUrl,
  type GroceryItem,
  type Recipe,
  type RecipeIngredient,
} from '@homeup/core';
import { navLinkClickHandler } from '@/lib/view-transitions';
import { useDataCache } from '@/lib/data-cache';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { ListItem, ListItemLeading, ListItemContent, ListItemTitle, ListItemTitleText, ListItemMeta } from '@/components/ui/list-item';

/** H3: ingredients-you-have progress, scoped to the row (~52px x 3px). */
function HaveMeter({ have, total }: { have: number; total: number }) {
  const pct = total > 0 ? Math.round((Math.min(have, total) / total) * 100) : 0;
  return (
    <span
      role="progressbar"
      aria-valuenow={have}
      aria-valuemin={0}
      aria-valuemax={total}
      className="inline-block h-[3px] w-[52px] shrink-0 overflow-hidden rounded-full bg-muted"
    >
      <span className="block h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
    </span>
  );
}

export function RecipeRow({
  recipe,
  ingredients,
  groceryItems,
  groceriesLinked,
  staples,
  onNavigate,
  onEdit,
  onDelete,
  onToggleToTry,
}: {
  recipe: Recipe;
  ingredients: RecipeIngredient[];
  groceryItems: GroceryItem[];
  /** recipes.groceries: the have/need fill and "Can make now" only show while it's on. */
  groceriesLinked: boolean;
  /** Household staples (useRecipeMatch): count as have. */
  staples?: ReadonlySet<string>;
  /** Runs before the descend navigation, e.g. the capture sheet closing itself. */
  onNavigate?: () => void;
  /** The row menu's Edit and Delete; omitted ones are left out. */
  onEdit?: () => void;
  onDelete?: () => void;
  /** The row menu's Tag as To try, or Remove To try tag (recipes.to-try). */
  onToggleToTry?: () => void;
}) {
  const meta = methodMeta(recipe.method);
  const { have, total } = recipeHaveCount(ingredients, groceryItems, staples);
  const ready = groceriesLinked && canBeMade(ingredients, groceryItems, staples);
  const router = useRouter();
  const href = `/recipes/${recipe.id}`;
  // Who added it ("From Guy", "From Guy's Assistant"), so a new recipe is easy to place.
  const { memberProfiles } = useDataCache();
  const addedBy = recipeAddedBy(recipe, memberProfiles ?? {});
  // Plain meta words (pill shape is reserved for tappable chips, PC1): the
  // method when one is set, then the cuisines.
  const kind = [...(recipe.method ? [meta.label] : []), ...recipeCuisines(recipe).map(capitalize)].join(', ');
  const photoUrl = useRecipePhotoUrl(recipe.photo_path);

  // Hearth §13.7 "Row menu": right-click with a mouse.
  const rowMenu = useRowContextMenu(() => ({
    title: recipe.title,
    kind: 'Recipe',
    actions: [
      {
        id: 'open',
        label: 'Open',
        group: 'open',
        icon: 'open',
        run: () => {
          onNavigate?.();
          router.push(href);
        },
      },
      { id: 'copy', label: 'Copy link', group: 'share', icon: 'copy', run: () => void navigator.clipboard?.writeText(new URL(href, window.location.href).toString()) },
      onEdit && { id: 'edit', label: 'Edit recipe', group: 'edit', icon: 'edit', run: onEdit },
      onToggleToTry && {
        id: 'to-try',
        label: recipe.to_try ? 'Remove To try tag' : 'Tag as To try',
        group: 'edit',
        icon: 'move',
        run: onToggleToTry,
      },
      onDelete && { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', danger: true, run: onDelete },
    ],
  }));

  return (
    <>
    {/* The menu sits beside the row, not in it: a click inside it must not reach the link. */}
    {rowMenu.menu}
    <ListItem asChild onContextMenu={rowMenu.onContextMenu}>
      {/* Hearth §8.1: descend — destination slides in from the right, this
          list draws back ~30% + dims. */}
      <Link
        href={href}
        onClick={(e) => {
          onNavigate?.();
          navLinkClickHandler('descend', router, href)(e);
        }}
      >
        {/* The recipe's picture when it has one; else its method glyph, the
            recipe's own content glyph (Hearth tenants), like a grocery's
            produce glyph. */}
        <ListItemLeading className="h-10 w-10 overflow-hidden rounded-xl bg-muted text-lg">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a signed storage link, not a static asset
            <img src={photoUrl} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />
          ) : (
            recipeGlyph(recipe.title, recipe.method)
          )}
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>
            <ListItemTitleText>{recipe.title}</ListItemTitleText>
          </ListItemTitle>
          <ListItemMeta className="gap-x-2.5">
            {/* Guy's pick A (Dec 6): a To try idea stays in the book with a small tag. Not a pill: pills are tappable chips (PC1). */}
            {recipe.to_try && (
              <span className="rounded-md bg-warning px-1.5 text-[11px] font-semibold leading-5 text-warning-foreground">To try</span>
            )}
            {kind && <span className="truncate">{kind}</span>}
            {ready ? (
              <span className="font-medium text-success">Can make now</span>
            ) : groceriesLinked && total > 0 ? (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                {have}/{total} have
                <HaveMeter have={have} total={total} />
              </span>
            ) : null}
            {addedBy && <span className="truncate">{addedBy}</span>}
          </ListItemMeta>
        </ListItemContent>
      </Link>
    </ListItem>
    </>
  );
}

function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
