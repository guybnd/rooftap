'use client';

// A text field over a saved value: shows what is typed until the person leaves
// the field, then saves what it reads as. A new saved value (another device,
// or a refused save put back) replaces the text.

import { useEffect, useState } from 'react';
import { parsePriceInput } from '../money-format';

export interface TypedField {
  text: string;
  /** On each key. */
  type: (text: string) => void;
  /** When the person leaves the field. */
  leave: () => void;
}

/** A whole number kept between `min` and `max`. */
export function useNumberField(value: number, { min, max, onSave }: { min: number; max: number; onSave: (n: number) => void }): TypedField {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return {
    text,
    type: (t) => setText(t.replace(/[^0-9]/g, '')),
    leave: () => {
      const n = Math.min(max, Math.max(min, Number(text) || min));
      setText(String(n));
      if (n !== value) onSave(n);
    },
  };
}

/**
 * A whole number in a form that stays valid on each key: `onText` gets the
 * digits at once, and the field keeps its own text until the person leaves it.
 * Without that a cleared field snaps back to "1", and typing 6 gives 16.
 */
export function useCountText(value: number, onText: (digits: string) => void): TypedField {
  const [typed, setTyped] = useState<string | null>(null);
  return {
    text: typed ?? String(value),
    type: (t) => {
      const digits = t.replace(/\D/g, '');
      setTyped(digits);
      onText(digits);
    },
    leave: () => setTyped(null),
  };
}

const centsText = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2));

/** An amount in cents, or null when the field is empty. */
export function useMoneyField(value: number | null, onSave: (cents: number | null) => void): TypedField {
  const [text, setText] = useState(centsText(value));
  useEffect(() => setText(centsText(value)), [value]);
  return {
    text,
    type: setText,
    leave: () => {
      const cents = text.trim() ? parsePriceInput(text) : null;
      if (cents !== value) onSave(cents);
      else setText(centsText(cents));
    },
  };
}
