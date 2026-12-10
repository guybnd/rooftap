// One row of a flattened list (FlashList) as a block of its page (HOUP-783).
// A grouped list drawn by `ListGroup` is one block per group, so it takes
// part in the page's arrive: Pop's sweep, Graphite's rise, Hearth's
// cascade. A flattened list draws each group row by row, and those rows were
// plain Views, so on Tasks, Checklists, Recipes and the other long lists only
// the header moved and the list snapped in. Every flattened list row sits in
// a ListSlice: the slices of one card (and the label above it) share the
// card's turn, so the card moves as one piece, as a ListGroup would.
import * as React from 'react';
import type { ViewProps } from 'react-native';
import { ArriveView } from './arrive';
import { cn } from '../lib/cn';
import { groupFrameClass, type RowPos } from '../lib/virtual-list';
import { usePopGroupFrame } from '../theme/sketch';
import { listCards } from '../lib/list-cards';
import { RowHost } from './row-host';

export { listCards };

export interface ListSliceProps extends ViewProps {
  /** The card this row belongs to, unique in the list (from `listCards`). Rows of one card move as one. */
  card: string;
  /** The row's place in its card: its frame slice. Leave out for a row with no frame (a group's label). */
  pos?: RowPos;
  /** False when a child draws the frame slice (a row that moves on its own, like a new to-do's drop in). */
  frame?: boolean;
}

/** A flattened list row: one block of its page, framed as its slice of the card. */
export function ListSlice({ card, pos, frame = true, className, style, children, ...props }: ListSliceProps) {
  const popFrame = usePopGroupFrame();
  const framed = frame && pos != null;
  return (
    <ArriveView group={`list:${card}`} className={cn(framed && groupFrameClass(pos), className)} style={[framed ? popFrame(pos) : null, style]} {...props}>
      {/* A framed slice is its row's place: a swiped row's fill wears the slice's corners (HOUP-774). */}
      {framed ? <RowHost pos={pos}>{children}</RowHost> : children}
    </ArriveView>
  );
}

/** `listCards`, kept while the rows stay the same. */
export function useListCards(rows: readonly { id: string; pos?: RowPos }[]): Map<string, string> {
  return React.useMemo(() => listCards(rows), [rows]);
}
