// What the web and phone screens of Groceries share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { GroceryQuickAddMatches, SuggestReAddItem } from './groceries';
import type { GroceryItem } from '../../types';
import type { LibraryOverride } from './item-library';
import type { GroceryDismissAction } from './grocery-dismiss';

// Need / Have / Got mapped onto the existing enum.
export const GROCERY_STATUS_OPTIONS = [
  { value: 'needed' as const, label: 'Need' },
  { value: 'have' as const, label: 'Have' },
  { value: 'bought' as const, label: 'Got' },
];

export interface QuickAddMatchesProps {
  matches: GroceryQuickAddMatches<GroceryItem>;
  onNeedAgain: (item: GroceryItem) => void;
  onAddLibrary: (entry: LibraryOverride) => void;
}

export interface ReAddSuggestionsProps {
  runningLow: SuggestReAddItem[];
  onAdd: (item: SuggestReAddItem) => void;
  onAddAll: () => void;
  onSnooze: (item: SuggestReAddItem, untilISO: string) => void;
  /** The remembered X choice; null = offer both Not now and Archive. */
  dismissAction: GroceryDismissAction | null;
  onDismiss: (item: SuggestReAddItem, action: GroceryDismissAction) => void;
  /** Chips shown before "Show N more"; the Home card passes a smaller cap. */
  cap?: number;
  /** 'group' (Groceries screen) heads the chips like an aisle: "Running low n"
   *  with Add all and Review as text buttons on that line, so the block reads
   *  as the list's first group instead of three rows of chrome. */
  variant?: 'default' | 'group';
}

export type RewardsCardsView = { kind: 'list' } | { kind: 'show'; id: string } | { kind: 'edit'; id: string | null };

export interface ShelfLifeOverride {
  item_name: string;
  shelf_life_days: number | null;
  typical_price_cents: number | null;
  aisle: string | null;
  hidden: boolean | null;
  created_at: string | null;
}

export type ShelfLifeSort = 'section' | 'name' | 'added';

/** An override carries real user data (not just a hidden tombstone). */
export const hasOverrideValues = (o: ShelfLifeOverride) =>
  o.shelf_life_days != null || o.typical_price_cents != null || (o.aisle != null && o.aisle !== '');

export const GROCERY_UNIT_SUGGESTIONS = ['kg', 'g', 'L', 'ml', 'pack', 'bunch', 'dozen', 'can', 'box', 'bottle'];
