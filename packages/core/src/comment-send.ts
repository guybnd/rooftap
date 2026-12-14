// HOUP-920 (pick page "Sending a comment", picks send=A, tap=A, arrive=A): the
// feel of posting a comment, ported from the mock's own values. Web
// (apps/web components/entity-comments.tsx) and phone (packages/ui
// components/entity-comments.tsx) both read these, so the move is tuned in
// one place.
import { POP_SPRING, popSpring, type PopSpring } from './pop-motion';
import type { EntityComment } from './comments';

export const COMMENT_SEND = {
  /** Your words fly from the box to the new bubble, and the bubbles above shuffle up, on Pop's spring (Punchy). */
  fly: POP_SPRING as PopSpring,
  /** The fly starts from the box's corner radius and lands on the bubble's. */
  flyRadiusFrom: 19,
  flyRadiusTo: 14,
  /** The flying copy fades up from this opacity over `flyFadeMs`. */
  flyOpacityFrom: 0.6,
  flyFadeMs: 120,
  /** The Send button dips to this scale and springs back at 0.6 of Punchy. */
  pressScale: 0.88,
  press: popSpring(0.6),
  /** Taps (tap=A): a light one as you press, a firmer one as the bubble lands. */
  landHapticMs: 200,
  /** Someone else's reply (arrive=A): slides in from the left on Punchy, fading in at 1.5x the travel. */
  arriveFromPx: -46,
  arriveOpacityRate: 1.5,
  /** ...then a small wiggle, with a light tap as it starts. */
  wiggleDelayMs: 260,
  wiggleMs: 320,
  wiggleDeg: [0, -2, 1.6, -0.8, 0] as readonly number[],
} as const;

/** The comment's own key for a list: an optimistic comment keeps its first key when the saved row replaces it, so it never mounts twice. */
export function commentKey(comment: EntityComment): string {
  return comment.localKey ?? comment.id;
}

/** The comments in reading order: oldest first, the newest by the box (the mock's messenger order). */
export function commentsOldestFirst(comments: readonly EntityComment[]): EntityComment[] {
  const at = (c: EntityComment) => Date.parse(c.created_at) || 0;
  return [...comments].sort((a, b) => at(a) - at(b));
}

/** Where the flying copy starts and ends, from the box and the new bubble, both measured in the same frame. */
export interface SendRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The fly at progress `v` (0 at the box, 1 at the bubble; past 1 while the spring overshoots). */
export function commentFlyAt(from: SendRect, to: SendRect, v: number): { x: number; y: number; width: number; radius: number } {
  'worklet';
  return {
    x: from.x + (to.x - from.x) * v,
    y: from.y + (to.y - from.y) * v,
    width: from.width + (to.width - from.width) * v,
    radius: COMMENT_SEND.flyRadiusFrom + (COMMENT_SEND.flyRadiusTo - COMMENT_SEND.flyRadiusFrom) * Math.min(1, v),
  };
}
