"use client";

import { useState } from "react";

/** The drag payload type a document row carries: its list key. */
export const DOC_DRAG_TYPE = "application/x-rooftap-document";

/** Drop handlers that file a dragged document into `folderId`, and whether one is over it now. No handlers without `onDrop`. */
export function useDocumentDrop(folderId: string | null, onDrop: ((docKey: string, folderId: string | null) => void) | null) {
  const [over, setOver] = useState(false);
  return {
    over,
    handlers: onDrop && {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes(DOC_DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        setOver(false);
        const key = e.dataTransfer.getData(DOC_DRAG_TYPE);
        if (!key) return;
        e.preventDefault();
        onDrop(key, folderId);
      },
    },
  };
}
