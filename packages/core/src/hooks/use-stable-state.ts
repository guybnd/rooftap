'use client';

// useState for fetched data: a set with the same content keeps the old
// object (core stable-value.ts), so a provider that stores each fetch's
// fresh objects does not redraw its consumers when nothing changed.
//
// Data providers keep fetched objects and arrays in this, never in a bare
// useState: apps/web/src/lib/stable-state.test.ts counts bare ones against
// a baseline that only shrinks.
import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import { keepIfEqual } from '../stable-value';

export function useStableState<T>(initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(initial);
  const setStable = useCallback<Dispatch<SetStateAction<T>>>((next) => {
    setValue((prev) => keepIfEqual(prev, typeof next === 'function' ? (next as (p: T) => T)(prev) : next));
  }, []);
  return [value, setStable];
}
