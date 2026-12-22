import * as React from 'react';

// HOUP-1036: a list row is drawn many times on a page, and every React hook it calls is built once
// per row. A row's touch machinery (refs, callbacks, states) is used only by the row under the
// finger, so it is held in a few hooks for the whole row instead of one hook per piece:
//
// - `useOnce(make)`: an object made once for the row (its refs, its fixed ids). One hook.
// - `useStableFns()`: `fn(name, body)` gives a function that never changes and always runs the
//   latest `body`, like `useLatestCallback`, for any number of functions. One hook.
// - `useFields(init)`: several states as one, with a setter per field that works like a state's own
//   setter (a value or an updater, no redraw for the same value). One hook.

/** An object made once for the component (its refs, ids and fixed parts). */
export function useOnce<T>(make: () => T): T {
  return React.useState(make)[0];
}

/** A plain ref object, for an object made by `useOnce`. */
export function ref<T>(current: T): { current: T } {
  return { current };
}

type AnyFn = (...args: never[]) => unknown;

/**
 * Returns `fn(name, body)`: a function that keeps its identity across renders and always calls the
 * latest `body` given under `name`. Call it on every render, in the same place, for each function.
 * Its result is for handlers, gestures, timers and effects, never for a call during render.
 */
export function useStableFns(): <F extends AnyFn>(name: string, body: F) => F {
  return React.useState(() => {
    const latest = new Map<string, AnyFn>();
    const stable = new Map<string, AnyFn>();
    return <F extends AnyFn>(name: string, body: F): F => {
      latest.set(name, body);
      let fn = stable.get(name);
      if (!fn) {
        fn = ((...args: never[]) => (latest.get(name) as AnyFn)(...args)) as AnyFn;
        stable.set(name, fn);
      }
      return fn as F;
    };
  })[0];
}

export type FieldSetters<T> = { readonly [K in keyof T]-?: React.Dispatch<React.SetStateAction<T[K]>> };

const settersOf = new WeakMap<object, unknown>();

/**
 * Several states held as one. Each field's setter takes a value or an updater, never changes, and
 * leaves the state as it is (no redraw) when the field already has that value.
 */
export function useFields<T extends Record<string, unknown>>(init: () => T): [T, FieldSetters<T>] {
  const [state, setState] = React.useState(init);
  let setters = settersOf.get(setState) as FieldSetters<T> | undefined;
  if (!setters) {
    const made: Record<string, unknown> = {};
    for (const key of Object.keys(state)) {
      made[key] = (next: unknown) =>
        setState((was) => {
          const value = typeof next === 'function' ? (next as (v: unknown) => unknown)(was[key]) : next;
          return Object.is(value, was[key]) ? was : { ...was, [key]: value };
        });
    }
    setters = made as FieldSetters<T>;
    settersOf.set(setState, setters);
  }
  return [state, setters];
}

/**
 * A dependency check for one effect that does the work of several: `changed(deps)` is true on its
 * first call and whenever a dep differs (Object.is) from the last call's, like an effect's deps.
 * Keep one per piece of work in a `useOnce` object and call it inside a deps-less effect.
 */
export function depsGate(): (deps: readonly unknown[]) => boolean {
  let last: readonly unknown[] | null = null;
  return (deps) => {
    if (last && last.length === deps.length && deps.every((d, i) => Object.is(d, last![i]))) return false;
    last = deps;
    return true;
  };
}
