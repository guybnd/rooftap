'use client';

// The Rewards page around useRewardsScreen, for both apps: the wallet's faces
// with their row menu, the figures and best cards above it, and which sheet a
// tap opens. The app opens the sheets, because the phone lets one leave
// before the next comes in.

import { useMemo } from 'react';
import type { LoyaltyCard } from '../../types';
import { dialog } from '../../dialog-store';
import type { RowMenu } from '../../row-actions';
import { cardFaceColor, cardTitle, type RewardScheme, type StoreMatch } from './rewards';
import { bestCardByShop, rewardsKpis, walletItemStats } from './rewards-dashboard';
import { cardHolderLabel, walletCardDetail } from './rewards-view';
import { useRewardsScreen } from './use-rewards-view';
import type { RewardsApi } from './use-rewards';

export interface RewardsSheets {
  /** The card itself, to scan. */
  card: (cardId: string) => void;
  /** Its form; null adds a card. */
  form: (cardId: string | null) => void;
  /** A scheme's stores and perks. */
  scheme: (schemeId: string) => void;
}

/** One face in the wallet. */
export interface WalletFace {
  card: LoyaltyCard;
  color: string;
  title: string;
  holder: string;
  detail: string | undefined;
  stats: ReturnType<typeof walletItemStats>;
  show: () => void;
  menu: () => RowMenu;
}

export function useRewardsPage({
  rewards,
  currentUserId,
  show,
  copyNumber,
}: {
  rewards: RewardsApi;
  currentUserId: string | null | undefined;
  show: RewardsSheets;
  /** Adds "Copy number" to a card's menu (web). */
  copyNumber?: (number: string) => void;
}) {
  const screen = useRewardsScreen(rewards, currentUserId);
  const { today, wallet } = screen;
  const { cards, schemes, partners, perks } = rewards;

  const kpis = useMemo(
    () => rewardsKpis({ cards, schemes, perks, today, cardName: (c) => cardTitle(c, rewards.schemeOf(c)) }),
    [cards, schemes, perks, today, rewards],
  );
  const bestRows = useMemo(() => bestCardByShop({ cards, schemes, partners, perks, today }), [cards, schemes, partners, perks, today]);

  const editStores = (card: LoyaltyCard) => {
    const id = screen.storesSchemeFor(card);
    if (id) show.scheme(id);
  };

  const faces: WalletFace[] = wallet.map((card) => {
    const scheme = rewards.schemeOf(card);
    const title = cardTitle(card, scheme);
    return {
      card,
      color: cardFaceColor(scheme, card.name),
      title,
      holder: cardHolderLabel(card),
      detail: walletCardDetail(card, scheme, partners, today) || undefined,
      stats: walletItemStats(scheme, partners, perks, today),
      show: () => show.card(card.id),
      menu: () => ({
        title,
        kind: 'Card',
        actions: [
          { id: 'show', label: 'Show card', group: 'open', icon: 'open', run: () => show.card(card.id) },
          copyNumber && { id: 'copy', label: 'Copy number', group: 'share', icon: 'copy', run: () => copyNumber(card.number) },
          { id: 'edit', label: 'Edit card', group: 'edit', icon: 'edit', run: () => show.form(card.id) },
          { id: 'stores', label: 'Edit stores and perks', group: 'edit', icon: 'edit', run: () => editStores(card) },
          {
            id: 'delete',
            label: 'Delete',
            group: 'danger',
            icon: 'delete',
            danger: true,
            run: async () => {
              if (await dialog.confirm({ title: 'Delete this card?', destructive: true })) rewards.deleteCard(card.id);
            },
          },
        ],
      }),
    };
  });

  return {
    ...screen,
    kpis,
    faces,
    editStores,
    best: {
      rows: bestRows,
      colorOf: (row: { scheme: RewardScheme | null }) => cardFaceColor(row.scheme),
      /** Your own card of the scheme first, then anyone's, then its stores. */
      onOpen: (row: { scheme: RewardScheme | null }) => {
        const id = row.scheme?.id;
        if (!id) return show.form(null);
        const own = wallet.find((c) => c.scheme_id === id && c.created_by === currentUserId) ?? wallet.find((c) => c.scheme_id === id);
        if (own) show.card(own.id);
        else show.scheme(id);
      },
    },
    showMatch: (match: StoreMatch) => {
      const target = screen.matchTarget(match);
      if (target.kind === 'card') show.card(target.id);
      else show.scheme(target.id);
    },
  };
}
