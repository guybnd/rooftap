'use client';

// Opens a list at one item (Guy, Dec 6): a route with `?focus=<id>` (core
// focusLink, used by the Assistant's change rows) scrolls the page to the row
// that carries `data-focus-id="<id>"` and flashes it once. A screen mounts
// <FocusFlash /> once and tags its rows; `onFocus` lets it first bring the
// item into view (pick its day, open its group). Phone twin:
// apps/mobile/src/components/focus-flash.tsx.
import { Suspense, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { focusParam, setFocusReveal } from '@homeup/core';

/** How long to look for the row while the page's data arrives. */
const FIND_MS = 5000;
/** How long the flash lasts: a hold, then the slow fade (the CSS animation in globals.css matches). */
const FLASH_MS = 1300;

export function FocusFlash({ onFocus }: { onFocus?: (id: string) => void }) {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <FocusFlashInner onFocus={onFocus} />
    </Suspense>
  );
}

function FocusFlashInner({ onFocus }: { onFocus?: (id: string) => void }) {
  const id = focusParam(`?${useSearchParams().toString()}`);
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;
  useEffect(() => {
    if (!id) return;
    onFocusRef.current?.(id);
    // Capped list cards show every row while the link opens (core focus-reveal.ts).
    setFocusReveal(id);
    let flashed: HTMLElement | null = null;
    let clear: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const find = () => {
      const rows = Array.from(document.querySelectorAll<HTMLElement>(`[data-focus-id="${CSS.escape(id)}"]`));
      // The first one on screen: a page can draw the same item twice (phone and wide layouts).
      return rows.find((el) => el.getClientRects().length > 0) ?? null;
    };
    const timer = setInterval(() => {
      const row = find();
      if (!row && Date.now() - started < FIND_MS) return;
      clearInterval(timer);
      setFocusReveal(null);
      if (!row) return;
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
      row.setAttribute('data-flash', '');
      flashed = row;
      clear = setTimeout(() => row.removeAttribute('data-flash'), FLASH_MS);
    }, 150);
    return () => {
      clearInterval(timer);
      setFocusReveal(null);
      if (clear) clearTimeout(clear);
      flashed?.removeAttribute('data-flash');
    };
  }, [id]);
  return null;
}
