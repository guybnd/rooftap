// Rooftap Assistant: the chat bubble's spot and its hold menu. Opening the
// pop-up itself goes through core assistant-door.ts.

/** The conversation id in an `/assistant/<id>` link (a push's url), or null. */
export function assistantConversationFromUrl(url: string): string | null {
  const m = /^\/assistant\/([^/?#]+)\/?(?:[?#].*)?$/.exec(url);
  return m && m[1] !== 'new' ? decodeURIComponent(m[1]) : null;
}

/**
 * Where the chat bubble sits after a drag: the side it snapped to and how
 * far up from its home spot (px). Kept for the session, so a bubble that
 * comes back sits where it was left; web also keeps it in the browser.
 */
export type BubbleSpot = { side: 'left' | 'right'; lift: number };

let bubbleSpotNow: BubbleSpot = { side: 'right', lift: 0 };

export function bubbleSpot(): BubbleSpot {
  return bubbleSpotNow;
}

export function setBubbleSpot(spot: BubbleSpot): void {
  bubbleSpotNow = spot;
}

/**
 * Where a dragged bubble lands. `centerX` is the bubble's centre across a
 * screen `width` wide; it snaps to the nearer side. `lift` (px up from home)
 * stays within 0 and `maxLift`.
 */
export function snapBubble(centerX: number, width: number, lift: number, maxLift: number): BubbleSpot {
  return {
    side: centerX < width / 2 ? 'left' : 'right',
    lift: Math.round(Math.min(Math.max(lift, 0), Math.max(maxLift, 0))),
  };
}

/**
 * Whether the bubble's hold menu opens below it: when the bubble sits in the
 * top half of the screen, so the menu has room. `homeBottom` is the gap from
 * the screen's bottom to the bubble's home spot (px), `size` its diameter.
 */
export function bubbleMenuBelow(spot: BubbleSpot, homeBottom: number, size: number, screenHeight: number): boolean {
  return homeBottom + spot.lift + size / 2 > screenHeight / 2;
}

/** The chats the bubble's hold menu offers: every chat but the one put away. */
export function bubbleMenuChoices<T extends { helper: string | null }>(choices: T[], current: string | null): T[] {
  return choices.filter((c) => c.helper !== current);
}
