'use client';

// What a drag on the Documents page picks up, where it may go and what the
// drop does: core `dragItems` with the web's icons, and the places at the top.
// The moving part is components/ui/carry.tsx. Phone twin: the app's
// documents/use-file-drag.ts.
import { dragItems, DROP_ACTIONS, type DragItemsInput, type DropAction, type DropStripActions } from '@homeup/core';
import { DOC_TYPE_GLYPH } from '@/components/documents/doc-type-glyph';
import type { CarrySource } from '@/components/ui/carry';
import { docFace, folderTarget } from '@/components/ui/folder-motion';
import { Bell, FileText, Lock, Share2, Trash2, type IconComponent } from '@/components/ui/icons';

const DROP_ICONS: Record<DropAction, IconComponent> = { share: Share2, remind: Bell, justMe: Lock, bin: Trash2 };

export interface FileDragOptions extends Omit<DragItemsInput, 'iconOf'> {
  /** Share, Remind me, Just me and Bin (HOUP-1136). */
  strip: DropStripActions;
  /** The key of the file that is open. */
  openKey: string | null;
}

export function useFileDrag({ strip, openKey, ...page }: FileDragOptions): CarrySource {
  const { select } = page.filing;
  const { held, item, peek, canDrop, onDrop } = dragItems({ ...page, iconOf: (doc) => DOC_TYPE_GLYPH[doc.docType] ?? FileText });
  return {
    held,
    item: (key) => {
      const face = item(key);
      return face && docFace(face);
    },
    look: (id) => {
      const inside = peek(id);
      return inside && { target: folderTarget({ ...inside.folder, id }), items: inside.files.map(docFace), line: inside.line };
    },
    canDrop,
    onDrop,
    tiles: (keys) => strip.offer(keys).map((action) => ({ ...DROP_ACTIONS[action], Icon: DROP_ICONS[action] })),
    onTile: (keys, tile, home) => strip.run(keys, tile as DropAction, home),
    ticked: () => select.keys,
    open: () => openKey,
    onTick: select.set,
  };
}
