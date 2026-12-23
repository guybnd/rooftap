'use client';

// What someone can do with a thing on the Shopper list, from its row and from
// its own page, on both apps.

import { useMemo } from 'react';
import { dialog } from '../../dialog-store';
import { undoToast } from '../../undo-toast';
import type { ShopperWant } from './shopper';

export interface WantActionsInput {
  /** The Shopper store's own writes (useStoreHelpers). */
  patchRow: (id: string, patch: Partial<ShopperWant>) => void;
  softDeleteRow: (id: string) => void;
}

export function useWantActions({ patchRow, softDeleteRow }: WantActionsInput) {
  return useMemo(() => {
    return {
      /** Marks it bought, with an Undo, or puts it back on the watchlist. */
      setBought: (want: ShopperWant, bought: boolean) => {
        if (!bought) return patchRow(want.id, { status: 'watching', bought_at: null });
        patchRow(want.id, { status: 'bought', bought_at: new Date().toISOString() });
        undoToast(`Marked ${want.title} as bought.`, () => patchRow(want.id, { status: want.status, bought_at: want.bought_at ?? null }));
      },
      /** Asks, then deletes it. */
      remove: async (want: ShopperWant) => {
        if (await dialog.confirm({ title: `Delete "${want.title}"?`, destructive: true })) softDeleteRow(want.id);
      },
    };
  }, [patchRow, softDeleteRow]);
}
