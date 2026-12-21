// Pop, a row sticker's face (Home feed, Guy's picks H and K, Dec 6): the
// outline, fill, corners, hard drop and person pill of the frame around a
// row (`PopRowFrameContext`), drawn right around the row itself. A row that
// swipes draws it inside its sliding layer (`SwipeActions`), so the whole
// sticker slides as one piece; a row that does not swipe draws it in place.
//
// The sticker sinks onto its drop while its row is pressed (Hearth 8.2): the
// `ListItem` inside drives `press` through `PopPressContext`.
import * as React from 'react';
import { PopPressContext, PopSinkBox, usePopPress, type PopPress } from '../primitives/pop-press';
import { PopRowBand, PopRowFrameContext, usePopRowFrame, type PopRowFrame } from '../theme/sketch';

/** A row sticker's drop, for a night row that has none to sink onto and still gives under the finger. */
const ROW_TRAVEL = { dx: 3, dy: 4 } as const;

export interface PopRowFaceProps {
  frame: PopRowFrame;
  /** The sticker's press. Null, or a row inside a list card (`frame.flat`), never sinks. */
  press: PopPress | null;
  children: React.ReactNode;
}

export function PopRowFace({ frame, press, children }: PopRowFaceProps) {
  const sinks = frame.flat ? null : press;
  const padding = React.useMemo(() => ({ paddingLeft: frame.left, paddingRight: frame.right }), [frame.left, frame.right]);
  // One style array between draws, so the sticker splits its style only when it changes.
  const style = React.useMemo(() => [frame.sticker, padding], [frame.sticker, padding]);
  return (
    <PopSinkBox style={style} press={sinks} travel={ROW_TRAVEL}>
      {frame.band ? <PopRowBand band={frame.band} ink={frame.ink} /> : null}
      {/* Rows nested inside this one (checklist items) are plain again. */}
      <PopRowFrameContext.Provider value={null}>
        <PopPressContext.Provider value={sinks}>{children}</PopPressContext.Provider>
      </PopRowFrameContext.Provider>
    </PopSinkBox>
  );
}

/**
 * A row that does not swipe, inside a row frame: its sticker drawn in place
 * and pressed by the row inside. Outside a frame it is just the row.
 */
export function PopStickerRow({ children }: { children: React.ReactNode }) {
  const frame = usePopRowFrame();
  const press = usePopPress();
  if (!frame) return <>{children}</>;
  return (
    <PopRowFace frame={frame} press={press}>
      {children}
    </PopRowFace>
  );
}
