'use client';

import { useEffect } from 'react';
import { useModules } from '../modules-store';
import { saveEveryList, type SaveListsPace } from './save-lists';

/** Saves every switched-on tile's lists on this device while the app is idle (save-lists.ts). `idle` must be stable. */
export function useSaveEveryList(
  groupId: string | null | undefined,
  { startAfterMs, stepMs, idle }: SaveListsPace & { idle?: () => boolean },
): void {
  const { enabled, schema } = useModules();
  useEffect(() => {
    if (!groupId) return;
    return saveEveryList({ groupId, enabled, schema, idle, startAfterMs, stepMs });
  }, [groupId, enabled, schema, idle, startAfterMs, stepMs]);
}
