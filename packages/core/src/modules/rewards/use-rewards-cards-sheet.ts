'use client';

// The Rewards cards sheet at the till (Groceries), for both apps: a list, one
// card to scan, and a small form.

import { useEffect, useState } from 'react';
import type { LoyaltyCard, LoyaltyCardFormat } from '../../types';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { envRandomUUID } from '../../data/store-environment';
import { loyaltyCards$ } from '../../data/stores/loyalty-cards-store';
import { dialog } from '../../dialog-store';
import { feel } from '../../feel';
import type { RewardsCardsView } from '../groceries/grocery-parts';
import { formatLoyaltyNumber, loyaltyNumberError, normalizeLoyaltyNumber } from './loyalty-cards';

export interface RewardsCardsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cards: LoyaltyCard[];
  groupId: string;
  /** Land on this card when the sheet opens. */
  initialCardId?: string | null;
  onSave: (card: LoyaltyCard) => void;
  onDelete: (card: LoyaltyCard) => void;
}

export function useRewardsCardsSheet({ open, cards, groupId, initialCardId, onSave, onDelete }: Omit<RewardsCardsSheetProps, 'onOpenChange'>) {
  /** The list, or the add form while there is no card. */
  const home = (): RewardsCardsView => (cards.length === 0 ? { kind: 'edit', id: null } : { kind: 'list' });
  // Each opening starts where the caller points, and on the phone the sheet
  // mounts as it opens, so the first view is already the right one.
  const start = (): RewardsCardsView => (initialCardId ? { kind: 'show', id: initialCardId } : home());
  const [view, setView] = useState<RewardsCardsView>(start);
  useEffect(() => {
    if (open) setView(start());
    // Only on open: later card edits must not yank the view around.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const shown = view.kind === 'show' ? cards.find((c) => c.id === view.id) : undefined;
  // The card as its form opened: a change that arrives meanwhile is not an edit made here.
  const [opened, setOpened] = useState<LoyaltyCard>();
  const editing = view.kind === 'edit' && view.id ? opened : undefined;
  const show = (id: string) => setView({ kind: 'show', id });
  const back = () => setView(home());

  return {
    view,
    shown,
    show,
    back,
    backLabel: cards.length > 1 ? 'All cards' : 'Rewards cards',
    add: () => setView({ kind: 'edit', id: null }),
    edit: (card: LoyaltyCard) => {
      setOpened(card);
      setView({ kind: 'edit', id: card.id });
    },
    remove: async (card: LoyaltyCard) => {
      const sure = await dialog.confirm({
        title: `Remove ${card.name}?`,
        message: 'It goes for everyone in your household.',
        confirmLabel: 'Remove',
        destructive: true,
      });
      if (!sure) return;
      onDelete(card);
      setView(cards.length > 1 ? { kind: 'list' } : { kind: 'edit', id: null });
    },
    /** The form's props; give it `key` so each card starts clean. */
    formKey: view.kind === 'edit' ? view.id ?? 'new' : undefined,
    form: {
      card: editing,
      showBack: cards.length > 0,
      // A card someone removed meanwhile has nothing left to show.
      onBack: () => (editing && cards.some((c) => c.id === editing.id) ? show(editing.id) : back()),
      onSubmit: (fields: TillCardFields) => {
        const card: LoyaltyCard = editing
          ? mergeEdit(liveRow(loyaltyCards$, editing), editing, { ...editing, ...fields }, [['number', 'format']])
          : { id: envRandomUUID(), group_id: groupId, created_by: null, ...fields, deleted: false, created_at: '', updated_at: '' };
        onSave(card);
        feel('success');
        show(card.id);
      },
    },
  };
}

export interface TillCardFields {
  name: string;
  number: string;
  format: LoyaltyCardFormat;
}

export interface TillCardFormProps {
  /** Edit this one; none adds a card. */
  card?: LoyaltyCard;
  showBack: boolean;
  onBack: () => void;
  onSubmit: (fields: TillCardFields) => void;
}

/** The sheet's small form: a name, the number and its code. */
export function useTillCardForm({ card, onSubmit }: Pick<TillCardFormProps, 'card' | 'onSubmit'>) {
  const [name, setName] = useState(card?.name ?? '');
  const [number, setNumber] = useState(card ? formatLoyaltyNumber(card.number) : '');
  const [format, setFormat] = useState<LoyaltyCardFormat>(card?.format ?? 'code128');
  const [tried, setTried] = useState(false);

  const normalized = normalizeLoyaltyNumber(number, format);
  const nameError = name.trim() ? null : 'Give the card a name';
  const numberError = loyaltyNumberError(normalized, format);

  return {
    name,
    setName,
    number,
    setNumber,
    format,
    setFormat,
    /** Shown once Save was tried. */
    nameError: tried ? nameError : null,
    numberError: tried ? numberError : null,
    submit: () => {
      setTried(true);
      if (nameError || numberError) return;
      onSubmit({ name: name.trim(), number: normalized, format });
    },
  };
}
