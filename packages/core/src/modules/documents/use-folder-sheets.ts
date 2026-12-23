'use client';

// The two folder sheets of Documents, once for both apps: where to move a
// file or folder, and what happens to the files of a folder that goes. Each
// app draws the sheet; its props, its state and its words come from here.

import { useEffect, useMemo, useState } from 'react';
import { dialog } from '../../dialog-store';
import type { DocumentFolder } from '../../types';
import { documentCountLabel, folderMoveOptions } from './document-folders';
import { folderFace, type FolderFace } from './folder-look';

/** Above this many destinations the move sheet grows a search field. */
const SEARCH_THRESHOLD = 8;

export interface FolderMoveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: DocumentFolder[];
  /** The folder being moved, whose subtree is no destination; null for a document. */
  movingFolderId: string | null;
  /** Where the item sits now; undefined when several items sit in different places. */
  currentFolderId: string | null | undefined;
  title: string;
  itemName: string | null;
  onSelect: (folderId: string | null) => void;
  onCreateAndMove: (name: string) => void;
}

/** One destination row: the tree's indent, or its path while searching. */
export interface FolderDestination {
  id: string | null;
  name: string;
  depth: number;
  path?: string;
  root: boolean;
  current: boolean;
  /** The folder's picture; the root has none. */
  face?: FolderFace;
}

export function useFolderMoveSheet({ open, onOpenChange, folders, movingFolderId, currentFolderId, onSelect, onCreateAndMove }: FolderMoveSheetProps) {
  const [query, setQuery] = useState('');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  // Each opening starts clean, whatever the last one left behind.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setNaming(false);
    setName('');
  }, [open]);

  const options = useMemo(() => folderMoveOptions(folders, movingFolderId), [folders, movingFolderId]);
  const q = query.trim().toLowerCase();
  const searching = q !== '';
  const rows: FolderDestination[] = searching
    ? options
        .filter((o) => [...o.path, o.folder.name].join(' ').toLowerCase().includes(q))
        .map((o) => ({ id: o.folder.id, name: o.folder.name, depth: 0, path: o.path.length > 0 ? o.path.join(' / ') : undefined, root: false, current: o.folder.id === currentFolderId, face: folderFace(o.folder) }))
    : [
        { id: null, name: 'All documents', depth: 0, root: true, current: currentFolderId === null },
        ...options.map((o) => ({ id: o.folder.id, name: o.folder.name, depth: o.depth + 1, root: false, current: o.folder.id === currentFolderId, face: folderFace(o.folder) })),
      ];

  return {
    query,
    setQuery,
    /** The sheet has enough destinations to search. */
    searchable: options.length > SEARCH_THRESHOLD,
    rows,
    /** "New folder" was tapped: the name field shows. */
    naming,
    startNaming: () => setNaming(true),
    name,
    setName,
    canCreate: name.trim() !== '',
    pick: (folderId: string | null) => {
      onOpenChange(false);
      if (folderId !== currentFolderId) onSelect(folderId);
    },
    create: () => {
      const trimmed = name.trim();
      if (!trimmed) return;
      onOpenChange(false);
      onCreateAndMove(trimmed);
    },
  };
}

export interface FolderDeleteSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderName: string;
  /** Documents in the folder and every folder under it. */
  documentCount: number;
  onDelete: (withDocuments: boolean) => void;
}

/** Left off, the documents go back to All documents; switched on, they go with the folder, and that asks once more. */
export function useFolderDeleteSheet({ open, onOpenChange, folderName, documentCount, onDelete }: FolderDeleteSheetProps) {
  const [withDocuments, setWithDocuments] = useState(false);

  // Each opening starts with the documents kept.
  useEffect(() => {
    if (open) setWithDocuments(false);
  }, [open]);

  const documents = documentCountLabel(documentCount);
  const deletesDocuments = withDocuments && documentCount > 0;
  return {
    withDocuments,
    setWithDocuments,
    switchLabel: `Delete its ${documents} too`,
    switchNote: withDocuments ? 'They are deleted along with the folder.' : 'Left off, they move back to All documents.',
    submitLabel: deletesDocuments ? `Delete folder and ${documents}` : 'Delete folder',
    submit: async () => {
      if (
        deletesDocuments &&
        !(await dialog.confirm({
          title: `Delete ${folderName} and ${documents}?`,
          message: 'The documents are deleted for everyone in the household. This can’t be undone.',
          confirmLabel: 'Delete all',
          destructive: true,
        }))
      ) {
        return;
      }
      onOpenChange(false);
      onDelete(deletesDocuments);
    },
  };
}
