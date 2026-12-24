'use client';

// What a drag on the Documents page picks up, where it may go and what the
// drop does: core `dragItems` with the web's icons, and the places at the top.
// The moving part is components/ui/folder-drag.tsx. Phone twin: the app's
// documents/use-file-drag.ts.
import { dragItems, type DragItemsInput, type DropStripActions } from '@homeup/core';
import { DOC_TYPE_GLYPH } from '@/components/documents/doc-type-glyph';
import type { FolderDragSource } from '@/components/ui/folder-drag';
import { FileText } from '@/components/ui/icons';

export interface FileDragOptions extends Omit<DragItemsInput, 'iconOf'> {
  /** Share, Remind me, Just me and Bin (HOUP-1136). */
  strip: DropStripActions;
  /** The key of the file that is open. */
  openKey: string | null;
}

export function useFileDrag({ strip, openKey, ...page }: FileDragOptions): FolderDragSource {
  const { select } = page.filing;
  return {
    ...dragItems({ ...page, iconOf: (doc) => DOC_TYPE_GLYPH[doc.docType] ?? FileText }),
    actions: strip.offer,
    onAction: strip.run,
    ticked: () => select.keys,
    open: () => openKey,
    onTick: select.set,
  };
}
