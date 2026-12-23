'use client';

// A cost's row (capture search and the changes under an Assistant reply) on both apps: its quick changes, the
// one note beside its provider, and its comments.

import { useCallback } from 'react';
import { commentLineParts, openCommentsSheet } from '../../comments-sheet';
import { getStoreEnvironment } from '../../data/store-environment';
import { useCommentsUnread } from '../../data/use-comment-reads';
import { useEntityCommentCount } from '../../data/use-entity-comments';
import { useToday } from '../../hooks/use-today';
import type { MemberProfiles } from '../../household-people';
import { timeAgo } from '../../relative-time';
import type { CostCadence, CostItem } from '../../types';
import { useCostCategoryChoices } from './cost-categories';
import { costRowDateLabel, expiryLabel, soonestCostExpiry } from './cost-dates';
import { costNeedsReminderSync } from './cost-form';
import { syncCostReminders } from './cost-reminders';
import { useCostBankLink } from './up-overview';

/** A contract or a discount that ends this soon, or has ended, takes the date's place on the row. */
const ENDS_SOON_DAYS = 30;

export interface CostRowNote {
  text: string;
  tone: 'muted' | 'warning' | 'danger' | 'success';
}

/** What the row says beside the provider. A line linked to the bank says when it was last paid instead of its date. */
export function costRowNote(item: CostItem, lastPaidAt: string | null | undefined): CostRowNote | null {
  const expiry = soonestCostExpiry(item);
  if (expiry && expiry.days <= ENDS_SOON_DAYS) return { text: expiryLabel(expiry.kind, expiry.days), tone: expiry.days < 0 ? 'danger' : 'warning' };
  const paid = lastPaidAt ? timeAgo(lastPaidAt) : null;
  if (paid) return { text: `Paid ${paid.toLowerCase()}`, tone: 'success' };
  const date = costRowDateLabel(item);
  return date ? { text: date, tone: 'muted' } : null;
}

export interface CostRowInput {
  item: CostItem;
  currentUserId: string | null;
  memberProfiles: MemberProfiles;
  /** Writes these fields and no others, so a change somebody else made meanwhile stays. */
  onPatch: (id: string, change: Partial<CostItem>) => void;
}

export function useCostRow({ item, currentUserId, memberProfiles, onPatch }: CostRowInput) {
  const { supabase } = getStoreEnvironment();
  // The row's dates, "ends in" and "paid 3d ago" move on at midnight.
  useToday();
  const bankLink = useCostBankLink(item.id);

  const patch = useCallback(
    (change: Partial<CostItem>) => {
      onPatch(item.id, change);
      const next = { ...item, ...change };
      // Its reminders carry its name, dates and payer.
      if (costNeedsReminderSync(next, item)) {
        void syncCostReminders(next, supabase, item).catch(() => {
          // Offline: the next change to the line puts its reminders right.
        });
      }
    },
    [item, onPatch, supabase],
  );

  const comments = useEntityCommentCount(supabase, { table: 'cost_item_comments', fkColumn: 'cost_item_id', entityId: item.id });
  const unread = useCommentsUnread(supabase, item.group_id, 'cost', item.id, comments.latest?.created_at);
  return {
    note: costRowNote(item, bankLink?.lastPaidAt),
    categoryChoices: useCostCategoryChoices(item.category),
    patch,
    /** A one-off has no contract or discount to end. */
    setCadence: (cadence: CostCadence) => patch(cadence === 'one_off' ? { cadence, end_date: null, discount_end_date: null } : { cadence }),
    comments: {
      count: comments.count,
      line: commentLineParts(comments, currentUserId, memberProfiles, unread),
      /** Opens them in the one sheet over the list (HOUP-892). */
      open: () => openCommentsSheet({ kind: 'cost', entityId: item.id, title: item.name, onChanged: comments.refresh }),
    },
  };
}
