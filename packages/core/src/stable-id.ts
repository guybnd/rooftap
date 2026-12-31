// The same uuid for the same text, on every device: the id of a row that
// something outside the app already names (a workout in the phone's health
// store, a day's total), so that the same one sent twice is one row. Not a
// secret and not for security.

/** One 32-bit half of a hash (FNV-1a, then a last mix). */
function hash32(text: string, seed: number): number {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** A uuid made from `text` (version 8: made by the app's own rule). */
export function stableUuid(text: string): string {
  const hex = [0, 0x9e3779b9, 0x3c6ef372, 0xdaa66d2b].map((seed) => hash32(`${seed}:${text}`, seed).toString(16).padStart(8, '0')).join('');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20)}`;
}
