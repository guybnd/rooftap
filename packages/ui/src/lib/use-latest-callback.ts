import * as React from 'react';

/**
 * A function that never changes and always calls the latest `fn`. Use it
 * for a callback that a memoised thing (a gesture in `useMemo`, an effect)
 * calls later, so a caller's fresh closure on every render does not rebuild
 * it. Call the result from handlers and gestures, never during render.
 */
export function useLatestCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = React.useRef(fn);
  ref.current = fn;
  return React.useCallback((...args: A) => ref.current(...args), []);
}
