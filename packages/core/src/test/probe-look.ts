// Test help for the look probes (the phone's look-probe.screen.test.tsx, the
// web's look-probe.test.ts): a look with every colour swapped for a loud one,
// and a check for colours of the real look that are still painted.
import type { PopLook } from '../pop-look';

const isColour = (v: unknown): v is string => typeof v === 'string' && /^(#|rgba?\(|transparent$)/.test(v);
/** Colours too common to tell where they came from. */
const ANYWHERE = new Set(['#FFFFFF', 'TRANSPARENT']);
/** The page ground is also the theme's own background token. */
const TOKENS = new Set(['ground']);

let made = 0;
/** A colour nothing in the app uses, a new one each time. */
const loud = () => `#${(0x5a0f00 + ((made++ * 0x0b17) % 0xffff)).toString(16).padStart(6, '0').toUpperCase()}`;

/** A copy of a table of colours, at any depth, with every colour swapped for a loud one of its own. */
export function loudCopy<T>(table: T): T {
  if (isColour(table)) return loud() as T;
  if (Array.isArray(table)) return table.map(loudCopy) as T;
  if (table && typeof table === 'object') return Object.fromEntries(Object.entries(table).map(([key, value]) => [key, loudCopy(value)])) as T;
  return table;
}

/** Every colour a look holds, as `role: colour`. */
export function lookColours(look: PopLook): Record<string, string> {
  const { blocks, ...roles } = look;
  return Object.fromEntries([...Object.entries(roles), ...Object.entries(blocks ?? {})].filter((e): e is [string, string] => isColour(e[1]) && !TOKENS.has(e[0])));
}

/** A colour in the ways a page writes it: hex, and the browser's own rgb(). */
function spellings(colour: string): string[] {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour);
  const rgb = hex ? hex.slice(1).map((h) => parseInt(h, 16)) : (colour.match(/[\d.]+/g) ?? []).map(Number);
  const [r, g, b, a] = rgb;
  const see = a === undefined ? [`rgb(${r},${g},${b})`, `rgb(${r} ${g} ${b}`, `rgba(${r},${g},${b},`] : [`rgba(${r},${g},${b},${a})`, `rgb(${r} ${g} ${b} / ${a})`];
  return [colour, ...see].map((s) => s.toLowerCase().replace(/\s+/g, ''));
}

/** The real look's colours found in what a page painted, by role. `allowed` are colours the page may hold for another reason (a page's own accent). */
export function leakedColours(look: PopLook, painted: string, allowed: readonly string[] = []): string[] {
  const text = painted.toLowerCase().replace(/\s+/g, '');
  const skip = new Set([...ANYWHERE, ...allowed.map((c) => c.toUpperCase())]);
  return Object.entries(lookColours(look))
    .filter(([, colour]) => !skip.has(colour.toUpperCase()))
    .filter(([, colour]) => spellings(colour).some((s) => text.includes(s)))
    .map(([role, colour]) => `${role}: ${colour}`);
}
