// What the Documents list tells the shared folder drag (ui FolderDragArea,
// HOUP-1129): what is under a finger, where each file and folder card is, and
// which folders the dock holds. Only asked while a finger rests on the list,
// so scrolling costs nothing.
import * as React from 'react';
import type { FlashListRef } from '@shopify/flash-list';
import {
  dockFolders,
  documentName,
  documentTypeHue,
  folderCards,
  foldersInParent,
  likelyFolder,
  MY_FILES_VIEW,
  type DocumentFiling,
  type DocumentFolder,
  type DragBox,
  type FolderCardFacts,
  type UnifiedDocument,
} from '@homeup/core';
import { FOLDER_CARD_GAP, folderCardPictureBox, useThemeMaterial, type FolderDock, type FolderDragSource, type RowPos } from '@homeup/ui';
import { FileText } from '@homeup/ui/src/icons';
import { DOC_TYPE_GLYPH } from './document-row';

// Folders and documents share one FlashList, so the row type is a union
// rather than a second list stacked above the first. Each section opens with
// its own label row, and each folder or document row draws its slice of its
// section's card.
export type DocRow =
  | { kind: 'label'; id: string; label: string; count: number; first: boolean }
  // Folder cards, two across (HOUP-1128): one row of the list per pair, so a long set stays virtual.
  | { kind: 'cards'; id: string; pair: FolderCardFacts[] }
  | { kind: 'more'; id: string; total: number }
  | { kind: 'doc'; id: string; doc: UnifiedDocument; pos: RowPos };

/** The list's side padding. */
export const LIST_PAD = 16;

const inside = (box: DragBox, x: number, y: number) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

export interface FileDragOptions {
  list: React.RefObject<FlashListRef<DocRow> | null>;
  head: FolderDragSource['head'];
  rows: readonly DocRow[];
  docs: readonly UnifiedDocument[];
  folders: DocumentFolder[];
  /** The open folder; null at the top and while a search spans every folder. */
  openId: string | null;
  filing: Pick<DocumentFiling, 'select' | 'dropOnFolder'>;
  onMenu: (doc: UnifiedDocument) => void;
  onFolder: (id: string) => void;
}

export function useFileDrag({ list, head, rows, docs, folders, openId, filing, onMenu, onFolder }: FileDragOptions): FolderDragSource {
  const { pop } = useThemeMaterial();
  const { select } = filing;
  const byKey = (key: string) => docs.find((d) => d.key === key);

  const boxOf = (index: number): DragBox | null => {
    const ref = list.current;
    const at = ref?.getLayout(index);
    if (!ref || !at) return null;
    return { x: LIST_PAD + at.x, y: at.y + ref.getFirstItemOffset() - ref.getAbsoluteLastScrollOffset(), w: at.width, h: at.height };
  };
  const cardsOf = (row: Extract<DocRow, { kind: 'cards' }>, box: DragBox) => {
    const w = (box.w - FOLDER_CARD_GAP) / 2;
    return row.pair.map((card, i) => ({ id: card.id, box: { x: box.x + i * (w + FOLDER_CARD_GAP), y: box.y, w, h: box.h - FOLDER_CARD_GAP } }));
  };
  const dockOf = (key: string, shown: DocumentFolder[], bestId: string | null, inner: boolean): FolderDock => ({
    key,
    folders: folderCards({ shown, folders, documents: docs as UnifiedDocument[], myFiles: 0 }),
    bestId,
    inner,
  });

  return {
    head,
    at: (x, y) => {
      for (let i = 0; i < rows.length; i += 1) {
        const box = boxOf(i);
        if (!box || box.y > y) return null;
        if (!inside(box, x, y)) continue;
        const row = rows[i];
        if (row.kind === 'doc') return { file: row.id };
        const card = row.kind === 'cards' ? cardsOf(row, box).find((c) => inside(c.box, x, y)) : undefined;
        return card && card.id !== MY_FILES_VIEW ? { folder: card.id } : null;
      }
      return null;
    },
    held: (key) => (select.on && select.keys.has(key) ? [key, ...[...select.keys].filter((k) => k !== key)] : [key]),
    file: (key) => {
      const doc = byKey(key);
      if (!doc) return null;
      const index = rows.findIndex((r) => r.id === key);
      return { key, title: documentName(doc), Icon: DOC_TYPE_GLYPH[doc.docType] ?? FileText, hue: documentTypeHue(doc.docType), box: index < 0 ? null : boxOf(index) };
    },
    page: () => {
      const found: { id: string; card: DragBox; picture: DragBox }[] = [];
      let around: DragBox | null = null;
      rows.forEach((row, i) => {
        const box = row.kind === 'cards' ? boxOf(i) : null;
        if (row.kind !== 'cards' || !box) return;
        around = around ? { ...around, h: box.y + box.h - around.y } : box;
        for (const { id, box: card } of cardsOf(row, box)) if (id !== MY_FILES_VIEW) found.push({ id, card, picture: folderCardPictureBox(card, pop) });
      });
      return { folders: found, around };
    },
    dock: (keys) => {
      const lead = byKey(keys[0]);
      if (!lead) return null;
      // A folder that already holds every one of them is no place to go.
      const same = keys.every((k) => (byKey(k)?.folderId ?? null) === (lead.folderId ?? null)) ? lead.folderId : null;
      const bestId = likelyFolder(lead, folders, docs);
      const shown = dockFolders(folders, openId, bestId).filter((f) => f.id !== same);
      return shown.length > 0 ? dockOf(`at:${openId}`, shown, bestId, false) : null;
    },
    inside: (id) => {
      const folder = folders.find((f) => f.id === id);
      const kids = foldersInParent(folders, id);
      return folder && kids.length > 0 ? dockOf(`in:${id}`, [folder, ...kids], null, true) : null;
    },
    onDrop: (keys, folderId, landed) => {
      // Carrying another file leaves the ticks alone.
      if (select.on && keys.some((k) => select.keys.has(k))) select.exit();
      filing.dropOnFolder(keys, folderId, landed);
    },
    onMenu: (key) => {
      const doc = byKey(key);
      if (!doc) return;
      if (select.on) select.toggle(doc);
      else onMenu(doc);
    },
    onFolder,
  };
}
