// What the Documents list tells the shared drag (ui CarryArea,
// HOUP-1129): what is under a finger, where each file and folder card is, and
// which folders the dock holds. Only asked while a finger rests on the list,
// so scrolling costs nothing.
import * as React from 'react';
import type { FlashListRef } from '@shopify/flash-list';
import {
  DROP_ACTIONS,
  dockFolders,
  dragItems,
  folderCards,
  folderIdOfKey,
  folderKey,
  foldersInParent,
  likelyFolder,
  MY_FILES_VIEW,
  PINS_ACROSS,
  type DocumentFolder,
  type DragBox,
  type DragItemsInput,
  type DropAction,
  type DropStripActions,
  type FolderCardFacts,
  type CarryDock,
  type UnifiedDocument,
  todayISO,
} from '@homeup/core';
import { docFace, FOLDER_CARD_GAP, folderCardPictureBox, folderTarget, PIN_GAP, useThemeMaterial, type CarrySource, type LeadingTileIcon, type RowPos } from '@homeup/ui';
import { Bell, FileText, Lock, Share2, Trash2 } from '@homeup/ui/src/icons';
import { rowsTop } from '@/components/page-scroll';
import { DOC_TYPE_GLYPH } from './doc-type-glyph';

// Folders and documents share one FlashList, so the row type is a union
// rather than a second list stacked above the first. Each section opens with
// its own label row, and each folder or document row draws its slice of its
// section's card.
export type DocRow =
  | { kind: 'label'; id: string; label: string; count: number; first: boolean; /** Over the last files of the page: the Tidy chip sits here. */ last?: boolean }
  // Folder cards, two across (HOUP-1128): one row of the list per pair, so a long set stays virtual.
  | { kind: 'cards'; id: string; pair: FolderCardFacts[] }
  // Pinned files, three across (HOUP-1138).
  | { kind: 'pins'; id: string; files: UnifiedDocument[] }
  | { kind: 'more'; id: string; total: number; of: 'folders' | 'pinned files' }
  | { kind: 'doc'; id: string; doc: UnifiedDocument; pos: RowPos };

const DROP_ICONS: Record<DropAction, LeadingTileIcon> = { share: Share2, remind: Bell, justMe: Lock, bin: Trash2 };

/** The list's side padding. */
export const LIST_PAD = 16;

const inside = (box: DragBox, x: number, y: number) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

export interface FileDragOptions extends Omit<DragItemsInput, 'iconOf'> {
  list: React.RefObject<FlashListRef<DocRow> | null>;
  head: CarrySource['head'];
  rows: readonly DocRow[];
  /** The open folder; null at the top and while a search spans every folder. */
  openId: string | null;
  /** Share, Remind me, Just me and Bin (HOUP-1136). */
  strip: DropStripActions;
  onMenu: (doc: UnifiedDocument) => void;
  /** What a tap on a file does, outside select mode. */
  onOpen: (doc: UnifiedDocument) => void;
  onOpenFolder: (id: string) => void;
}

export function useFileDrag({ list, head, rows, openId, strip, onMenu, onOpen, onOpenFolder, ...items }: FileDragOptions): CarrySource {
  const { pop } = useThemeMaterial();
  const { docs, folders, filing: { select } } = items;
  const { held, item, peek, canDrop, onDrop } = dragItems({ ...items, iconOf: (doc) => DOC_TYPE_GLYPH[doc.docType] ?? FileText });
  const byKey = (key: string) => docs.find((d) => d.key === key);

  /** In select mode every press ticks. */
  const press = (key: string, then: (doc: UnifiedDocument) => void) => {
    const doc = byKey(key);
    if (doc) (select.on ? select.toggle : then)(doc);
  };

  /** Asks the phone once where the rows are, then answers for any of them. */
  const boxes = () => {
    const ref = list.current;
    const top = ref ? rowsTop(ref, head.current) : 0;
    return (index: number): DragBox | null => {
      const at = ref?.getLayout(index);
      return at ? { x: LIST_PAD + at.x, y: top + at.y, w: at.width, h: at.height } : null;
    };
  };
  const cardsOf = (row: Extract<DocRow, { kind: 'cards' }>, box: DragBox) => {
    const w = (box.w - FOLDER_CARD_GAP) / 2;
    return row.pair.map((card, i) => ({ id: card.id, box: { x: box.x + i * (w + FOLDER_CARD_GAP), y: box.y, w, h: box.h - FOLDER_CARD_GAP } }));
  };
  /** The folder cards the list has drawn, each with its box. */
  const cardsInView = () => {
    const boxOf = boxes();
    return rows.flatMap((row, i) => {
      const box = row.kind === 'cards' ? boxOf(i) : null;
      return row.kind === 'cards' && box ? cardsOf(row, box).map((c) => ({ ...c, row: box })) : [];
    });
  };
  const dockOf = (key: string, shown: DocumentFolder[], bestId: string | null, inner: boolean): CarryDock => ({
    key,
    targets: folderCards({ shown, folders, documents: docs as UnifiedDocument[], myFiles: 0, today: todayISO() }).map(folderTarget),
    bestId,
    inner,
  });

  return {
    head,
    at: (x, y) => {
      const boxOf = boxes();
      for (let i = 0; i < rows.length; i += 1) {
        const box = boxOf(i);
        if (!box || box.y > y) return null;
        if (!inside(box, x, y)) continue;
        const row = rows[i];
        if (row.kind === 'doc') return { item: row.id };
        if (row.kind === 'pins') {
          const pin = row.files[Math.floor((x - box.x) / ((box.w + PIN_GAP) / PINS_ACROSS))];
          return pin ? { hold: () => onMenu(pin) } : null;
        }
        const card = row.kind === 'cards' ? cardsOf(row, box).find((c) => inside(c.box, x, y)) : undefined;
        return card ? { target: card.id, key: folderKey(card.id) } : null;
      }
      return null;
    },
    held,
    item: (key) => {
      const face = item(key);
      if (!face) return null;
      const folder = folderIdOfKey(key);
      const index = rows.findIndex((r) => r.id === key);
      const box = folder ? cardsInView().find((c) => c.id === folder)?.box : index < 0 ? null : boxes()(index);
      return { ...docFace(face), box: box ?? null };
    },
    look: (id) => {
      const at = cardsInView().find((c) => c.id === id);
      const inside = at && peek(id);
      return inside ? { target: folderTarget({ ...inside.folder, id, name: '' }), items: inside.files.map(docFace), line: inside.line, card: at.box, picture: folderCardPictureBox(at.box, pop) } : null;
    },
    page: (keys) => {
      const cards = cardsInView();
      const last = cards.at(-1)?.row;
      return {
        targets: cards.filter((c) => c.id !== MY_FILES_VIEW && (!keys || canDrop(keys, c.id))).map(({ id, box }) => ({ id, card: box, picture: folderCardPictureBox(box, pop) })),
        around: last ? { ...cards[0].row, h: last.y + last.h - cards[0].row.y } : null,
      };
    },
    dock: (keys) => {
      const lead = byKey(keys[0]);
      const bestId = lead ? likelyFolder(lead, folders, docs) : null;
      const shown = dockFolders(folders, openId, bestId).filter((f) => canDrop(keys, f.id));
      return shown.length > 0 ? dockOf(`at:${openId}`, shown, bestId, false) : null;
    },
    inside: (id, keys) => {
      const folder = folders.find((f) => f.id === id);
      const kids = foldersInParent(folders, id).filter((f) => canDrop(keys, f.id));
      return folder && kids.length > 0 ? dockOf(`in:${id}`, [folder, ...kids], null, true) : null;
    },
    onDrop,
    tiles: (keys) => strip.offer(keys).map((action) => ({ ...DROP_ACTIONS[action], Icon: DROP_ICONS[action] })),
    onTile: (keys, tile, home) => strip.run(keys, tile as DropAction, home),
    onMenu: (key) => press(key, onMenu),
    onOpen: (key) => {
      const folder = folderIdOfKey(key);
      if (folder) onOpenFolder(folder);
      else press(key, onOpen);
    },
  };
}
