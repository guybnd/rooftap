import type { ReactNode } from 'react';

/** One thing that was changed for you, with a way back (HOUP-1133, HOUP-1196). */
export interface UndoRow {
  id: string;
  title: string;
  /** What changed, in a few words. */
  meta: string;
  /** Its tile, drawn by the page. */
  lead: ReactNode;
  undone: boolean;
}

/** What the sheet that lists changes takes, on both apps: ui and web `UndoListSheet`. Documents' Tidy was the first. */
export interface UndoListSheetProps {
  open: boolean;
  title: string;
  rows: readonly UndoRow[];
  onUndo: (id: string) => void;
  onClose: () => void;
  /** A button beside Good that goes on with the rest ("Tidy 12 more"). */
  more?: { label: string; run: () => void } | null;
}
