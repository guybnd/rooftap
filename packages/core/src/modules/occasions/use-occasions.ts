'use client';

// Occasions module: the household's occasions, gift ideas and wishlists,
// with the writes both apps' Occasions screens make. A gift idea's Budget
// line (occasions.costs) and Shopper watch (occasions.shopper) are written
// here too, so the two apps can't drift on what a surprise reveals.

import { useCallback, useEffect, useMemo } from 'react';
import type { CostItem } from '../../types';
import type { ShopperWant } from '../shopper/shopper';
import { costItems$, giftIdeas$, occasions$, shopperWants$, wishlistItems$ } from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { todayISO } from '../../date-utils';
import {
  buildGiftIdea,
  buildGiftWant,
  giftCostName,
  giftCostsToReveal,
  hidesFromSomeoneNew,
  ideaKeptFrom,
  planGiftCost,
  sortOccasions,
  wishlistOccasion,
  type GiftIdea,
  type Occasion,
  type WishlistItem,
} from './occasions';
import { useToday } from '../../hooks/use-today';

export interface SaveIdeaOptions {
  /** Keep a Budget line for it (needs occasions.costs). */
  inBudget: boolean;
  /** Add a Shopper watch for it, when it has none (needs occasions.shopper). */
  watch: boolean;
}

/**
 * `features` are the occasions.costs and occasions.shopper module features:
 * without one, ideas save without that module's link.
 */
export function useOccasions(
  groupId: string | undefined,
  currentUserId: string | null | undefined,
  features: { costs: boolean; shopper: boolean },
) {
  const o$ = occasions$(groupId);
  const i$ = giftIdeas$(groupId);
  const w$ = wishlistItems$(groupId);
  const costs$ = costItems$(features.costs ? groupId : undefined);
  const wants$ = shopperWants$(features.shopper ? groupId : undefined);
  useReconnectSync(o$);
  useReconnectSync(i$);
  useReconnectSync(w$);
  const loaded = useStoreLoaded(o$, i$, w$);

  const today = useToday();
  // useRows keeps each array's identity until a row changes, so the reveal effect below runs on a change,
  // not on every render.
  const rawOccasions = useRows(o$);
  const ideas = useRows(i$);
  const wishlist = useRows(w$);
  // Only the Budget lines and Shopper watches an idea links to: a change to any other cost or want
  // no longer redraws Occasions.
  const linkedCostIds = useMemo(() => new Set(ideas.map((i) => i.cost_item_id).filter((id): id is string => !!id)), [ideas]);
  const linkedWantIds = useMemo(() => new Set(ideas.map((i) => i.shopper_want_id).filter((id): id is string => !!id)), [ideas]);
  const costRows = useRows(costs$, (c) => linkedCostIds.has(c.id));
  const wantRows = useRows(wants$, (w) => linkedWantIds.has(w.id));
  const costs = useMemo(() => new Map(costRows.map((c) => [c.id, c])), [costRows]);
  const wants = useMemo(() => new Map(wantRows.map((w) => [w.id, w])), [wantRows]);

  const occasions = useMemo(() => sortOccasions(rawOccasions, today), [rawOccasions, today]);
  const occasionById = useMemo(() => new Map(rawOccasions.map((o) => [o.id, o])), [rawOccasions]);

  const occasionHelpers = useStoreHelpers(o$, currentUserId);
  const ideaHelpers = useStoreHelpers(i$, currentUserId);
  const wishHelpers = useStoreHelpers(w$, currentUserId);
  const costHelpers = useStoreHelpers(costs$, currentUserId);
  const wantHelpers = useStoreHelpers(wants$, currentUserId);
  const patchCost = costHelpers.patchRow;

  const linkedCostOf = useCallback(
    (idea: Pick<GiftIdea, 'cost_item_id'> | null | undefined): CostItem | null => {
      const cost = idea?.cost_item_id ? costs.get(idea.cost_item_id) : undefined;
      return cost && !cost.deleted ? cost : null;
    },
    [costs],
  );

  const linkedWantOf = useCallback(
    (idea: Pick<GiftIdea, 'shopper_want_id'> | null | undefined): ShopperWant | null => {
      const want = idea?.shopper_want_id ? wants.get(idea.shopper_want_id) : undefined;
      return want && !want.deleted ? want : null;
    },
    [wants],
  );

  // Once a kept gift's day has passed, its Budget line can say what it was.
  // Only people who can see the idea run this, so the name never comes from
  // the person it was kept from.
  useEffect(() => {
    if (!features.costs) return;
    for (const { id, name } of giftCostsToReveal(ideas, occasionById, costs, today)) {
      patchCost(id, { name });
    }
  }, [features.costs, costs, ideas, occasionById, today, patchCost]);

  /**
   * Save an idea with its links, kept from everyone its occasion is kept from
   * (ideaKeptFrom). When the save hides it from someone who could see it, the
   * row is replaced (hidesFromSomeoneNew) so their device drops its copy.
   * `opts` null: only who it is kept from changed, so its links keep the rest,
   * like an amount edited in Costs. Returns the idea as written.
   */
  const writeIdea = useCallback(
    (input: GiftIdea, occasion: Occasion | null, opts: SaveIdeaOptions | null): GiftIdea => {
      const next = { ...input, hidden_from: ideaKeptFrom({ chosen: input.hidden_from, occasion, me: currentUserId, createdBy: input.created_by }) };
      const prev = ideas.find((i) => i.id === next.id) ?? null;
      let idea = next;
      if (prev && hidesFromSomeoneNew(prev.hidden_from, next.hidden_from)) {
        ideaHelpers.softDeleteRow(prev.id);
        idea = { ...next, id: envRandomUUID(), created_at: '', updated_at: '' };
      }

      if (features.costs && !opts) {
        const cost = linkedCostOf(idea);
        const name = cost && giftCostName(idea, occasion, cost.start_date ?? today, today);
        if (cost && name && name !== idea.title && name !== cost.name) costHelpers.patchRow(cost.id, { name });
      } else if (features.costs && opts) {
        const planned = planGiftCost({
          idea,
          inBudget: opts.inBudget,
          occasion,
          existing: linkedCostOf(idea),
          newId: envRandomUUID,
          today,
          createdBy: currentUserId,
        });
        const { change } = planned;
        if (change.kind === 'create') costHelpers.writeRow(change.cost);
        else if (change.kind === 'update') costHelpers.patchRow(change.id, change.patch);
        else if (change.kind === 'remove') costHelpers.softDeleteRow(change.id);
        idea = planned.idea;
      }

      if (features.shopper) {
        const want = linkedWantOf(idea);
        if (want) {
          // The watch follows the idea's "Keep it from".
          const same = (want.hidden_from ?? []).join() === idea.hidden_from.join();
          if (!same) wantHelpers.patchRow(want.id, { hidden_from: [...idea.hidden_from] });
        } else if (opts?.watch) {
          const made = buildGiftWant({ id: envRandomUUID(), idea, occasion, today, createdBy: currentUserId ?? null });
          wantHelpers.writeRow(made);
          idea = { ...idea, shopper_want_id: made.id, status: idea.status === 'idea' ? 'watching' : idea.status };
        }
      }

      ideaHelpers.writeRow(idea);
      return idea;
    },
    [ideas, features.costs, features.shopper, linkedCostOf, linkedWantOf, today, currentUserId, ideaHelpers, costHelpers, wantHelpers],
  );

  const saveIdea = useCallback(
    (idea: GiftIdea, opts: SaveIdeaOptions): GiftIdea => writeIdea(idea, idea.occasion_id ? occasionById.get(idea.occasion_id) ?? null : null, opts),
    [writeIdea, occasionById],
  );

  /** Keeping an occasion from someone keeps the ideas already under it from them too. */
  const saveOccasion = useCallback(
    (occasion: Occasion) => {
      for (const idea of ideas) {
        if (idea.occasion_id !== occasion.id) continue;
        const kept = ideaKeptFrom({ chosen: idea.hidden_from, occasion, me: currentUserId, createdBy: idea.created_by });
        if (hidesFromSomeoneNew(idea.hidden_from, kept)) writeIdea(idea, occasion, null);
      }
      occasionHelpers.writeRow(occasion);
    },
    [ideas, writeIdea, currentUserId, occasionHelpers],
  );

  /** The idea goes with its Budget line. Its Shopper watch stays, as Shopper's own. */
  const deleteIdea = useCallback(
    (idea: GiftIdea) => {
      const cost = linkedCostOf(idea);
      if (cost) costHelpers.softDeleteRow(cost.id);
      ideaHelpers.softDeleteRow(idea.id);
    },
    [linkedCostOf, costHelpers, ideaHelpers],
  );

  /** An occasion goes with the ideas you can see under it, and their Budget lines. */
  const deleteOccasion = useCallback(
    (occasionId: string) => {
      for (const idea of ideas) if (idea.occasion_id === occasionId) deleteIdea(idea);
      occasionHelpers.softDeleteRow(occasionId);
    },
    [ideas, deleteIdea, occasionHelpers],
  );

  const saveWish = useCallback((item: WishlistItem) => wishHelpers.writeRow(item), [wishHelpers]);
  const deleteWish = useCallback((id: string) => wishHelpers.softDeleteRow(id), [wishHelpers]);

  /** "I'll get this": a gift idea for a wishlist item, kept from its owner, under their next birthday. */
  const takeWish = useCallback(
    (item: WishlistItem): GiftIdea | null => {
      if (!groupId || item.user_id === currentUserId) return null;
      const occasion = wishlistOccasion(item.user_id, rawOccasions, today);
      const idea = buildGiftIdea({
        id: envRandomUUID(),
        groupId,
        title: item.title,
        occasionId: occasion?.id ?? null,
        forUserId: item.user_id,
        priceCents: item.price_cents,
        url: item.url,
        wishlistItemId: item.id,
        hiddenFrom: [item.user_id],
        createdBy: currentUserId ?? null,
      });
      return writeIdea(idea, occasion, { inBudget: false, watch: false });
    },
    [groupId, currentUserId, rawOccasions, today, writeIdea],
  );

  return {
    loaded,
    today,
    occasions,
    occasionById,
    ideas,
    wishlist,
    linkedCostOf,
    linkedWantOf,
    saveOccasion,
    deleteOccasion,
    saveIdea,
    deleteIdea,
    saveWish,
    deleteWish,
    takeWish,
  };
}

export type OccasionsApi = ReturnType<typeof useOccasions>;

/**
 * Occasions alone, for the Calendar (calendar.occasions): no gift ideas,
 * wishlists or budget writes. `groupId` undefined opens the inert store.
 */
export function useOccasionDays(groupId: string | undefined): Occasion[] {
  const o$ = occasions$(groupId);
  useReconnectSync(o$);
  return useRows(o$);
}
