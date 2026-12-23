'use client';

// The match step after a scan ("is it your ...?", new to Groceries, matched,
// staples) on web and phone: its sections, the answers given so far and the
// writes on the way out. Each app draws the sheet.

import { useMemo, useState } from 'react';
import type { GroceryItem, RecipeIngredient } from '../../types';
import { feel } from '../../feel';
import { scanFreshName } from './recipe-parts';
import { itemMatchLibrary } from './recipes';
import { summarizeScanMatch, type MatchContext } from './scan-match';

const MATCHED_SHOWN = 6;

export interface ScanMatchSheetProps {
  open: boolean;
  /** Looks right, or the sheet closed: go on to the review. */
  onDone: () => void;
  /** The scanned draft's ingredient rows (live from the store). */
  ingredients: RecipeIngredient[];
  groceryItems: GroceryItem[];
  allIngredients: RecipeIngredient[];
  context: (library: readonly string[]) => MatchContext;
  /** The household's answers are stored (else staples are the defaults and answers last this scan). */
  canRemember: boolean;
  staplesShown: string[];
  /** "Same": link the row to `itemName` and remember it. */
  onSame: (ingredient: RecipeIngredient, itemName: string) => void;
  /** "New": keep the row as its own item and stop asking. */
  onNew: (ingredient: RecipeIngredient) => void;
  onSetStaple: (name: string, staple: boolean) => void;
  onAddToList: (ingredient: RecipeIngredient, name: string) => void;
}

export function useScanMatchSheet(props: Omit<ScanMatchSheetProps, 'open'>) {
  const { ingredients, groceryItems, allIngredients, context, onDone, onSame, onNew, onSetStaple, onAddToList } = props;
  const [saidNew, setSaidNew] = useState<ReadonlySet<string>>(new Set());
  const [toList, setToList] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [editStaples, setEditStaples] = useState(false);
  const [newStaple, setNewStaple] = useState('');

  const ctx = useMemo(() => context(itemMatchLibrary(groceryItems, allIngredients)), [context, groceryItems, allIngredients]);
  const summary = useMemo(() => {
    const s = summarizeScanMatch(ingredients, groceryItems, ctx);
    // A "New" answer that couldn't be stored still moves the row this scan.
    const answered = s.check.filter((r) => saidNew.has(r.ingredient.id));
    return {
      ...s,
      check: s.check.filter((r) => !saidNew.has(r.ingredient.id)),
      fresh: [...s.fresh, ...answered].sort((a, b) => a.ingredient.position - b.ingredient.position),
    };
  }, [ingredients, groceryItems, ctx, saidNew]);
  const adding = summary.fresh.filter((r) => toList.has(r.ingredient.id));
  const hidden = summary.matched.length - MATCHED_SHOWN;

  return {
    summary,
    counted: summary.check.length + summary.fresh.length + summary.matched.length,
    matchedShown: showAll ? summary.matched : summary.matched.slice(0, MATCHED_SHOWN),
    /** "+3 more" or "Show less"; null when every match fits. */
    moreLabel: hidden > 0 ? (showAll ? 'Show less' : `+${hidden} more`) : null,
    toggleMore: () => setShowAll((v) => !v),
    sayNew: (ingredient: RecipeIngredient) => {
      feel('tick');
      setSaidNew((s) => new Set(s).add(ingredient.id));
      onNew(ingredient);
    },
    saySame: (row: (typeof summary.check)[number]) => {
      feel('tick');
      if (row.match.kind === 'check') onSame(row.ingredient, row.match.item);
    },
    setStaple: (name: string, staple: boolean) => {
      feel('tick');
      onSetStaple(name, staple);
    },
    isAdding: (id: string) => toList.has(id),
    setAdding: (id: string, on: boolean) =>
      setToList((s) => {
        const next = new Set(s);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
    editStaples,
    toggleEditStaples: () => setEditStaples((v) => !v),
    newStaple,
    setNewStaple,
    addStaple: () => {
      const name = newStaple.trim();
      if (!name) return;
      feel('tick');
      onSetStaple(name, true);
      setNewStaple('');
    },
    doneLabel: adding.length > 0 ? `Add ${adding.length} to Groceries` : 'Looks right',
    finish: () => {
      if (adding.length > 0) feel('commit');
      for (const r of adding) onAddToList(r.ingredient, scanFreshName(r));
      setToList(new Set());
      onDone();
    },
  };
}
