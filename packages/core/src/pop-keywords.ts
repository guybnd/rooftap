'use client';

// Pop keyword pictures (BUILD-SPEC "Keyword pictures: A"): a row whose title
// names a sure thing (the dentist, the bins, a birthday) shows that thing's
// icon. On a row with a leading tile the icon takes the tile's glyph spot; a
// row with no tile gets one small icon after its title. Pop only, and a device
// choice in Appearance (on until changed). Keep the list short and sure: a
// wrong picture reads worse than none.
import { useSyncExternalStore } from 'react';
import { deviceKeyValue } from './data/store-environment';

/** The keyword icons, named after their Phosphor icon. */
export type PopKeywordIcon =
  | 'Tooth' | 'Trash' | 'Plant' | 'Bed' | 'Books' | 'BatteryFull' | 'Headphones' | 'Bank'
  | 'Coffee' | 'Cake' | 'Key' | 'Barbell' | 'Student' | 'PawPrint' | 'ShieldCheck' | 'Confetti'
  | 'Car' | 'Scissors';

/** Each icon with the whole words that call it, first match wins. */
export const POP_KEYWORDS: readonly { icon: PopKeywordIcon; words: readonly string[] }[] = [
  { icon: 'Tooth', words: ['dentist', 'dental', 'orthodontist'] },
  { icon: 'PawPrint', words: ['vet', 'vets', 'vet\'s'] },
  { icon: 'Trash', words: ['bins', 'bin night', 'rubbish', 'recycling'] },
  { icon: 'Plant', words: ['plants', 'water the plants', 'garden'] },
  { icon: 'Bed', words: ['bed sheets', 'sheets', 'make the bed'] },
  { icon: 'Books', words: ['library', 'library books'] },
  { icon: 'BatteryFull', words: ['battery', 'batteries'] },
  { icon: 'Headphones', words: ['headphones', 'earbuds'] },
  { icon: 'Bank', words: ['bank'] },
  { icon: 'Coffee', words: ['coffee'] },
  { icon: 'Cake', words: ['birthday', 'bday'] },
  { icon: 'Key', words: ['lease', 'rent'] },
  { icon: 'Barbell', words: ['gym', 'workout'] },
  { icon: 'Student', words: ['school', 'homework'] },
  { icon: 'ShieldCheck', words: ['insurance'] },
  { icon: 'Confetti', words: ['party', 'hosting'] },
  { icon: 'Car', words: ['car service', 'rego', 'car wash'] },
  { icon: 'Scissors', words: ['haircut', 'hairdresser', 'barber'] },
];

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MATCHERS = POP_KEYWORDS.map(({ icon, words }) => ({
  icon,
  re: new RegExp(`(^|[^\\p{L}\\p{N}])(${words.map(escape).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'iu'),
}));

/** The keyword icon a title calls for, or null. */
export function popKeywordIcon(text: string | null | undefined): PopKeywordIcon | null {
  if (!text) return null;
  for (const { icon, re } of MATCHERS) if (re.test(text)) return icon;
  return null;
}

// ── Device choice ──────────────────────────────────────────────────────────
const KEY = 'homeup-pop-keywords';
let current: boolean | null = null;
const listeners = new Set<() => void>();

export function getPopKeywords(): boolean {
  if (current === null) {
    let stored: string | null = null;
    try {
      stored = deviceKeyValue()?.getItem(KEY) ?? null;
    } catch {
      // Store unavailable: the default holds.
    }
    if (!deviceKeyValue()) return stored !== 'off';
    current = stored !== 'off';
  }
  return current;
}

export function setPopKeywords(on: boolean): void {
  current = on;
  try {
    deviceKeyValue()?.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Store unavailable: the choice holds for this session.
  }
  listeners.forEach((listener) => listener());
}

export function subscribePopKeywords(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether this device shows keyword pictures under Pop. */
export function usePopKeywords(): boolean {
  return useSyncExternalStore(subscribePopKeywords, getPopKeywords, () => true);
}

/** For tests: forget the cached choice. */
export function resetPopKeywordsForTests(): void {
  current = null;
}
