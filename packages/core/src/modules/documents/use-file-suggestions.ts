'use client';

// HOUP-1056: the suggestions a file still has, for its row in both apps: the
// dot beside its name, and the row menu's action that opens the Filed card
// again for it.

import { useModules } from '../../modules-store';
import type { UnifiedDocument } from './documents';
import { openFiledAgain, openSuggestions, suggestionsLabel } from './filed-card';

export interface FileSuggestions {
  label: string;
  open: () => void;
}

/** The same, for a menu that opens on a tap. */
export function fileSuggestions(doc: UnifiedDocument, modules: Pick<ReturnType<typeof useModules>, 'feature'>): FileSuggestions | null {
  const count = doc.legacy || !doc.storeId ? 0 : openSuggestions(doc, { assistant: modules.feature('documents.tell') }).length;
  return count ? { label: suggestionsLabel(count), open: () => openFiledAgain(doc) } : null;
}

export function useFileSuggestions(doc: UnifiedDocument): FileSuggestions | null {
  return fileSuggestions(doc, useModules());
}
