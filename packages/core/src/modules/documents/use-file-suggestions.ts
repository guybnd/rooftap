'use client';

// HOUP-1056: the suggestions a file still has, for its row in both apps: the
// dot beside its name, and the row menu's action that opens the Filed card
// again for it.

import { useModules } from '../../modules-store';
import type { UnifiedDocument } from './documents';
import { openFiledAgain, openSuggestions, suggestionsLabel } from './filed-card';

export function useFileSuggestions(doc: UnifiedDocument): { label: string; open: () => void } | null {
  const assistant = useModules().feature('documents.tell');
  const count = doc.legacy || !doc.storeId ? 0 : openSuggestions(doc, { assistant }).length;
  return count ? { label: suggestionsLabel(count), open: () => openFiledAgain(doc) } : null;
}
