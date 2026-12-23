'use client';

// The rewards cards Groceries shows at the checkout. A card linked to a
// scheme goes by the scheme's name, as it does in Rewards, and renaming it
// here renames the scheme: one name, whichever screen changed it. With Rewards
// off (or a server without it) a card keeps its own name.
import { useCallback, useMemo } from 'react';
import type { LoyaltyCard } from '../../types';
import { loyaltyCards$, rewardSchemes$ } from '../../data/stores';
import { syncedGroupId } from '../../store-modules';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useRows } from '../../data/use-rows';
import { useModules } from '../../modules-store';
import { sortLoyaltyCards } from './loyalty-cards';
import { cardTitle } from './rewards';

export function useLoyaltyWallet(groupId: string | undefined, currentUserId: string | null | undefined) {
  const { enabled } = useModules();
  const cards$ = loyaltyCards$(groupId);
  const schemes$ = rewardSchemes$(syncedGroupId(rewardSchemes$, groupId, enabled));
  useReconnectSync(cards$);
  useReconnectSync(schemes$);
  const rows = useRows(cards$);
  const schemes = useRows(schemes$);
  const { writeRow: writeCard, softDeleteRow: softDeleteCard } = useStoreHelpers(cards$, currentUserId);
  const { patchRow: patchScheme } = useStoreHelpers(schemes$, currentUserId);

  const cards = useMemo(() => {
    const byId = new Map(schemes.map((s) => [s.id, s]));
    return sortLoyaltyCards(rows.map((c) => ({ ...c, name: cardTitle(c, c.scheme_id ? byId.get(c.scheme_id) : null) })));
  }, [rows, schemes]);

  const saveCard = useCallback(
    (card: LoyaltyCard) => {
      const scheme = card.scheme_id ? schemes.find((s) => s.id === card.scheme_id) : undefined;
      if (scheme && scheme.name !== card.name) patchScheme(scheme.id, { name: card.name });
      writeCard(card);
    },
    [schemes, patchScheme, writeCard],
  );
  const deleteCard = useCallback((card: LoyaltyCard) => softDeleteCard(card.id), [softDeleteCard]);

  return { cards, saveCard, deleteCard };
}
