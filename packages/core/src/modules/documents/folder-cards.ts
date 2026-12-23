// What the folder cards at the top of Documents show (HOUP-1128, Guy's pick C
// of Dec 23 2026), once for the phone and the web page: which cards, in which
// order, and what each one says.
import type { DocumentFolder } from '../../types';
import type { RowMenu } from '../../row-actions';
import { documentCountLabel, folderContentsLabel, MY_FILES_VIEW } from './document-folders';
import { folderFace, type FolderFace } from './folder-look';

/** Cards on the page before "Show all" ("What if I have more folders?", 2026-12-23). */
export const FOLDER_CARDS_SHOWN = 8;

export interface FolderCardFacts extends FolderFace {
  /** The folder's id, or MY_FILES_VIEW. */
  id: string;
  name: string;
  line: string;
  /** Something is in it, so its picture shows paper. */
  filled: boolean;
  /** What a screen reader hears instead of "<name>, folder, <line>". */
  label?: string;
}

export interface FolderCardsInput {
  /** The folders of the open level, in order. */
  shown: readonly DocumentFolder[];
  folders: DocumentFolder[];
  documents: { folderId?: string | null }[];
  /** Your own Just me files when "My files" leads the cards, else 0 (HOUP-851). */
  myFiles: number;
}

export function folderCards({ shown, folders, documents, myFiles }: FolderCardsInput): FolderCardFacts[] {
  const cards = shown.map((folder): FolderCardFacts => {
    const line = folderContentsLabel(folders, documents, folder.id);
    return { id: folder.id, name: folder.name, line, filled: line !== 'Empty', ...folderFace(folder) };
  });
  if (myFiles === 0) return cards;
  const line = documentCountLabel(myFiles);
  return [{ id: MY_FILES_VIEW, name: 'My files', line, filled: true, icon: 'lock', colour: 'lavender', label: `My files, only you can see them, ${line}` }, ...cards];
}

/** The cards on the page now, and how many a "Show all" row stands for (0: no row). A folder someone just made is never behind that row: it opens instead. */
export function cappedFolderCards<T extends { id: string }>(cards: readonly T[], all: boolean, newFolderId: string | null): { cards: readonly T[]; total: number } {
  // One more card takes the place of the row that would hide it.
  if (all || cards.length <= FOLDER_CARDS_SHOWN + 1 || cards.slice(FOLDER_CARDS_SHOWN).some((c) => c.id === newFolderId)) return { cards, total: 0 };
  return { cards: cards.slice(0, FOLDER_CARDS_SHOWN), total: cards.length };
}

/** A folder's own menu: a hold or the more button on the phone, a right-click on the web. */
export function folderRowMenu(folder: Pick<DocumentFolder, 'name'>, run: { open?: () => void; edit: () => void; move: () => void; remove: () => void }): RowMenu {
  return {
    title: folder.name,
    kind: 'Folder',
    actions: [
      ...(run.open ? [{ id: 'open', label: 'Open', group: 'open' as const, icon: 'open' as const, run: run.open }] : []),
      { id: 'move', label: 'Move to folder', group: 'set', icon: 'move', run: run.move },
      { id: 'edit', label: 'Edit folder', group: 'edit', icon: 'edit', run: run.edit },
      { id: 'delete', label: 'Delete folder', group: 'danger', icon: 'delete', danger: true, run: run.remove },
    ],
  };
}
