'use client';

// Pop keyword pictures (BUILD-SPEC "Keyword pictures: A"): a row whose title
// names a sure thing (the dentist, the bins, a birthday) shows that thing's
// icon. On a row with a leading tile the icon takes the tile's glyph spot; a
// row with no tile gets one small icon after its title. Pop only, and a device
// choice in Appearance (on until changed). Keep the list short and sure: a
// wrong picture reads worse than none.
import { useSyncExternalStore } from 'react';
import { deviceKeyValue } from './data/store-environment';
import { localPrefKey } from './local-prefs';

/** The keyword icons, named after their Phosphor icon. */
export type PopKeywordIcon =
  | 'Tooth' | 'Trash' | 'Plant' | 'Bed' | 'Books' | 'BatteryFull' | 'Headphones' | 'Bank'
  | 'Coffee' | 'Cake' | 'Key' | 'Barbell' | 'Student' | 'PawPrint' | 'ShieldCheck' | 'Confetti'
  | 'Car' | 'Scissors'
  // Health checks
  | 'Stethoscope' | 'TestTube' | 'Eye' | 'Syringe'
  // Bills and subscriptions (cost lines)
  | 'SpotifyLogo' | 'GooglePlayLogo' | 'Newspaper' | 'Cloud' | 'Television' | 'MusicNotes' | 'WifiHigh'
  | 'Phone' | 'Lightning' | 'Flame' | 'Drop' | 'GasPump' | 'Train' | 'Airplane' | 'FilmSlate'
  // Shopping (grocery rows and chips)
  | 'Pill' | 'Baby' | 'Egg' | 'Cow' | 'Cheese' | 'Bread' | 'Carrot' | 'Orange' | 'Avocado' | 'Pepper'
  | 'Fish' | 'Shrimp' | 'Grains' | 'Cookie' | 'Wine' | 'BeerBottle' | 'ToiletPaper' | 'SprayBottle'
  | 'Dog' | 'Cat';

/** Each icon with the whole words that call it, first match wins. */
export const POP_KEYWORDS: readonly { icon: PopKeywordIcon; words: readonly string[] }[] = [
  { icon: 'Tooth', words: ['dentist', 'dental', 'orthodontist'] },
  { icon: 'TestTube', words: ['blood work', 'blood test', 'blood tests', 'bloods', 'pathology'] },
  { icon: 'Eye', words: ['eye test', 'eye exam', 'optometrist', 'optician'] },
  { icon: 'Syringe', words: ['vaccine', 'vaccines', 'vaccination', 'vaccinations', 'flu shot'] },
  { icon: 'PawPrint', words: ['vet', 'vets', 'vet\'s'] },
  { icon: 'Stethoscope', words: ['checkup', 'check-up', 'doctor', 'gp'] },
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
  { icon: 'Barbell', words: ['gym', 'workout', 'work out'] },
  { icon: 'Student', words: ['school', 'homework'] },
  { icon: 'ShieldCheck', words: ['insurance'] },
  { icon: 'Confetti', words: ['party', 'hosting'] },
  { icon: 'Car', words: ['car service', 'rego', 'car wash'] },
  { icon: 'Scissors', words: ['haircut', 'hairdresser', 'barber'] },
  { icon: 'SpotifyLogo', words: ['spotify'] },
  { icon: 'GooglePlayLogo', words: ['google play'] },
  { icon: 'Newspaper', words: ['new york times', 'nyt', 'newspaper', 'the guardian', 'news'] },
  { icon: 'Cloud', words: ['google one', 'icloud', 'dropbox', 'onedrive', 'cloud storage'] },
  { icon: 'Television', words: ['netflix', 'disney+', 'disney plus', 'youtube premium', 'foxtel', 'kayo', 'hbo', 'prime video', 'tv licence'] },
  { icon: 'MusicNotes', words: ['apple music', 'music', 'tidal'] },
  { icon: 'WifiHigh', words: ['internet', 'wifi', 'wi-fi', 'nbn', 'broadband'] },
  { icon: 'Phone', words: ['phone bill', 'phone plan', 'mobile plan'] },
  { icon: 'Lightning', words: ['electricity', 'power bill'] },
  { icon: 'Flame', words: ['gas bill'] },
  { icon: 'Drop', words: ['water bill'] },
  { icon: 'GasPump', words: ['fuel', 'petrol', 'diesel'] },
  { icon: 'Train', words: ['train ticket', 'opal', 'myki'] },
  { icon: 'Airplane', words: ['flight', 'flights', 'airfare'] },
  { icon: 'FilmSlate', words: ['cinema', 'movies', 'movie night'] },
  { icon: 'Pill', words: ['vitamins', 'medicine', 'panadol', 'pharmacy', 'chemist'] },
  { icon: 'Baby', words: ['nappies', 'diapers', 'wipes', 'formula'] },
  { icon: 'Egg', words: ['eggs', 'egg'] },
  { icon: 'Cow', words: ['milk', 'yoghurt', 'yogurt', 'cream'] },
  { icon: 'Cheese', words: ['cheese', 'butter'] },
  { icon: 'Bread', words: ['bread', 'loaf', 'bagels', 'wraps', 'rolls', 'toast'] },
  { icon: 'Carrot', words: ['carrot', 'carrots', 'vegetables', 'veggies', 'onion', 'onions', 'garlic', 'potato', 'potatoes', 'broccoli', 'spinach', 'lettuce', 'zucchini', 'tomatoes', 'tomato', 'cucumber'] },
  { icon: 'Orange', words: ['fruit', 'orange', 'oranges', 'apple', 'apples', 'banana', 'bananas', 'lemons', 'lemon', 'grapes', 'berries'] },
  { icon: 'Avocado', words: ['avocado', 'avocados'] },
  { icon: 'Pepper', words: ['capsicum', 'chilli', 'chillies'] },
  { icon: 'Fish', words: ['fish', 'salmon', 'tuna'] },
  { icon: 'Shrimp', words: ['prawns', 'shrimp'] },
  { icon: 'Grains', words: ['rice', 'pasta', 'flour', 'oats', 'cereal', 'noodles'] },
  { icon: 'Cookie', words: ['biscuits', 'cookies', 'snacks', 'chips', 'crackers', 'chocolate'] },
  { icon: 'Wine', words: ['wine'] },
  { icon: 'BeerBottle', words: ['beer'] },
  { icon: 'ToiletPaper', words: ['toilet paper', 'paper towels', 'tissues', 'loo roll'] },
  { icon: 'SprayBottle', words: ['detergent', 'dishwashing liquid', 'dishwasher tablets', 'bleach', 'cleaner', 'laundry powder', 'soap'] },
  { icon: 'Dog', words: ['dog food'] },
  { icon: 'Cat', words: ['cat food', 'kitty litter', 'cat litter'] },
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
const KEY = localPrefKey('pop.keywords');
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
