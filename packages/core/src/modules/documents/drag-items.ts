// What is in hand on the Documents page, and what a drop of it does
// (HOUP-1131, HOUP-1135), once for both apps: which files a press picks up,
// how a file or folder looks on its card, what a held folder shows and where
// it can go. Where things are on the screen is each app's own
// (use-file-drag.ts there).
import type { ComponentType } from 'react';
import { todayISO } from '../../date-utils';
import { canTakeItems, folderDescendantIds, folderIdOfKey, MY_FILES_VIEW } from './document-folders';
import { documentTypeHue, type UnifiedDocument } from './documents';
import { documentName } from './use-document-actions';
import { folderCards } from './folder-cards';
import { folderFace, type FolderFace } from './folder-look';
import { LOOK_INSIDE } from '../../carry/look-inside';
import type { SectionHue } from '../../section-hues';
import type { DocumentFiling } from './use-document-filing';
import type { DocumentFolder } from '../../types';

export interface DragItemsInput {
  docs: readonly UnifiedDocument[];
  folders: DocumentFolder[];
  /** Your own Just me files, which "My files" holds (HOUP-851). */
  myFiles: readonly UnifiedDocument[];
  filing: Pick<DocumentFiling, 'select' | 'dropOnFolder' | 'dropFolder'>;
  /** The app's icon for a file. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  iconOf: (doc: UnifiedDocument) => ComponentType<any>;
}

/** A file as a card shows it, on a peek and in the hand. */
export interface FileFace {
  key: string;
  title: string;
  hue: SectionHue;
  /** The app's own icon component. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Icon: ComponentType<any>;
  folder?: undefined;
}

/** A folder as its card and its sheet of paper show it. */
export interface CarriedFolderFace {
  key: string;
  title: string;
  folder: FolderFace & { filled: boolean };
}

/** What a held folder shows, its newest files first, and what its card says it holds. */
export interface PeekInside {
  folder: FolderFace & { filled: boolean };
  files: FileFace[];
  line: string;
}

export interface DragItems {
  /** What a press on this one picks up, it first: it alone, or every ticked file. */
  held: (key: string) => string[];
  item: (key: string) => FileFace | CarriedFolderFace | null;
  peek: (folderId: string) => PeekInside | null;
  /** Null is the top level. */
  canDrop: (keys: readonly string[], into: string | null) => boolean;
  onDrop: (keys: string[], into: string | null, landed: Promise<void>) => void;
}

/** The newest files in a folder and under it, or your own for "My files". */
export function peekDocuments(docs: readonly UnifiedDocument[], folders: DocumentFolder[], folderId: string, myFiles: readonly UnifiedDocument[]): UnifiedDocument[] {
  const under = folderDescendantIds(folders, folderId);
  const inside = folderId === MY_FILES_VIEW ? myFiles : docs.filter((d) => d.folderId === folderId || (!!d.folderId && under.has(d.folderId)));
  return [...inside].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)).slice(0, LOOK_INSIDE.shown);
}

/** Something was done with these files: select mode ends when they were ticked. Carrying another file leaves the ticks alone. */
export function endSelectFor(select: Pick<DocumentFiling['select'], 'on' | 'keys' | 'exit'>, keys: readonly string[]): void {
  if (select.on && keys.some((k) => select.keys.has(k))) select.exit();
}

export function dragItems({ docs, folders, myFiles, filing, iconOf }: DragItemsInput): DragItems {
  const { select } = filing;
  const face = (doc: UnifiedDocument): FileFace => ({ key: doc.key, title: documentName(doc), Icon: iconOf(doc), hue: documentTypeHue(doc.docType) });
  return {
    held: (key) => (select.on && select.keys.has(key) ? [key, ...[...select.keys].filter((k) => k !== key)] : [key]),
    item: (key) => {
      const folder = folders.find((f) => f.id === folderIdOfKey(key));
      if (folder) return { key, title: folder.name, folder: { ...folderFace(folder), filled: docs.some((d) => d.folderId === folder.id) } };
      const doc = docs.find((d) => d.key === key);
      return doc ? face(doc) : null;
    },
    peek: (id) => {
      const [card] = folderCards({ shown: folders.filter((f) => f.id === id), folders, documents: docs as UnifiedDocument[], myFiles: id === MY_FILES_VIEW ? myFiles.length : 0, today: todayISO() });
      if (!card) return null;
      const { icon, colour, filled, line } = card;
      return { folder: { icon, colour, filled }, files: peekDocuments(docs, folders, id, myFiles).map(face), line };
    },
    canDrop: (keys, into) => canTakeItems(keys, into, docs, folders),
    onDrop: (keys, into, landed) => {
      const folder = folderIdOfKey(keys[0]);
      if (folder) return filing.dropFolder(folder, into, landed);
      endSelectFor(select, keys);
      filing.dropOnFolder(keys, into, landed);
    },
  };
}
