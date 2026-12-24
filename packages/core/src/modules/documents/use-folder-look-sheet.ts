'use client';

// The New folder and Icon and colour sheet (HOUP-1127), once for both apps:
// what it holds while it is open, what each tap does and what a save sends.
// Each app draws it (ui FolderLookSheet, web components/documents).

import { useCallback, useRef, useState } from 'react';
import type { DocumentFolder } from '../../types';
import { changeFolderLook, folderFace, folderLookChanges, folderLookDraft, isAutomaticLook, type FolderLookChange, type FolderLookDraft } from './folder-look';

const NEW: FolderLookDraft = { name: '', icon: null, colour: null, showsExpiry: true };

export interface FolderLookSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folder to change, or null to make one. */
  folder: Pick<DocumentFolder, 'name' | 'icon' | 'color' | 'shows_expiry'> | null;
  /** The name a new folder starts with. */
  suggestedName?: string;
  /** Whether the server keeps a picture and a colour (server feature documents.folder-looks). Without it the sheet asks for the name alone. */
  looks: boolean;
  /** Everything for a new folder; only what changed for one that exists. */
  onSave: (changes: Partial<FolderLookDraft>) => void;
}

/** Mount it with the sheet: its state starts from the folder it opens on. */
export function useFolderLookSheet({ onOpenChange, folder, suggestedName, onSave }: FolderLookSheetProps) {
  const [opened] = useState<FolderLookDraft>(() => (folder ? folderLookDraft(folder) : NEW));
  const [draft, setDraft] = useState<FolderLookDraft>(() => (folder ? opened : { ...NEW, name: suggestedName ?? '' }));
  // One function for the sheet's whole life, so a memoised button never draws again for it.
  const change = useCallback((tap: FolderLookChange) => setDraft((d) => changeFolderLook(d, tap)), []);
  // The sheet still takes an Enter or a tap while it slides away.
  const saved = useRef(false);
  const canSave = draft.name.trim() !== '';
  return {
    title: folder ? 'Edit folder' : 'New folder',
    submitLabel: folder ? 'Save' : 'Create',
    draft,
    face: folderFace({ name: draft.name, icon: draft.icon, color: draft.colour }),
    automatic: isAutomaticLook(draft),
    change,
    /** The switch for "14 Jan" on the card (HOUP-1137); a new folder has nothing to expire yet. */
    expirySwitch: folder ? { label: 'Show what expires next', checked: draft.showsExpiry, onChange: (on: boolean) => change({ type: 'expiry', on }) } : null,
    canSave,
    save: () => {
      if (!canSave || saved.current) return;
      saved.current = true;
      onOpenChange(false);
      const changes = folder ? folderLookChanges(opened, draft) : { ...draft, name: draft.name.trim() };
      if (Object.keys(changes).length > 0) onSave(changes);
    },
  };
}
