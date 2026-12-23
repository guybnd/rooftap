// What the web and phone screens of Occasions share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).

/** Pop: gift chips are small ink-outlined stickers, readable on any card colour. */
export const GIFT_WORD = { bought: 'bought', booked: 'booked', watching: 'watching', idea: 'idea' } as const;
