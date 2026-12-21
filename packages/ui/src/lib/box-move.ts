// Moves a view about its centre (React Native's default origin) from its laid-out box to a target box.
// The weather band's nine-piece box is built from it (pop-shrink-header.tsx, HOUP-1000).

/** Moves a view laid out at (x, y, w, h) to (tx, ty, tw, th), about its centre. */
export function boxMove(x: number, y: number, w: number, h: number, tx: number, ty: number, tw: number, th: number) {
  'worklet';
  return {
    transform: [
      { translateX: tx + tw / 2 - (x + w / 2) },
      { translateY: ty + th / 2 - (y + h / 2) },
      { scaleX: w > 0 ? Math.max(0, tw) / w : 1 },
      { scaleY: h > 0 ? Math.max(0, th) / h : 1 },
    ],
  };
}
