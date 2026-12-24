// A page that is one list, at its top, stays there when rows come in above the
// first one (HOUP-1128): FlashList would hold that row in place, so a new
// folder scrolled the page and hid itself and the header.
import * as React from 'react';
import { Text } from 'react-native';
import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { FlashListRef } from '@shopify/flash-list';
import { PAGE_HEAD } from '@homeup/core';
import { LIST_STUB } from './flash-list-stub';

const { ThemeProvider } = await import('@homeup/ui');
const { bringRowIntoView, PageList, rowsTop } = await import('@/components/page-scroll');

const atRest = { ...LIST_STUB };
/** The folded bar with no status bar in a test (useFoldedBarClearance). */
const BAR = PAGE_HEAD.barPx + 8;
afterEach(() => {
  cleanup();
  Object.assign(LIST_STUB, atRest);
});

const ref = React.createRef<FlashListRef<string>>();
const page = (rows: string[]) => (
  <ThemeProvider themeId="pop-night">
    <PageList ref={ref} head={<Text>Files</Text>} data={rows} keyExtractor={(r) => r} renderItem={({ item }) => <Text>{item}</Text>} />
  </ThemeProvider>
);

it('lets new rows push the page down while its first row is in view', () => {
  const rows = ['b', 'c'];
  const r = render(page(rows));
  const before = LIST_STUB.pushed;
  r.rerender(page(rows));
  expect(LIST_STUB.pushed).toBe(before);
  LIST_STUB.scrolled = LIST_STUB.head - BAR;
  r.rerender(page(['a', ...rows]));
  expect(LIST_STUB.pushed).toBe(before + 1);
  expect(ref.current).not.toBeNull();
});

it('keeps the place of someone who has scrolled past it', () => {
  const r = render(page(['b', 'c']));
  const before = LIST_STUB.pushed;
  LIST_STUB.scrolled = LIST_STUB.head - BAR + 1; // Its first row is under the folded bar.
  r.rerender(page(['a', 'b', 'c']));
  expect(LIST_STUB.pushed).toBe(before);
});

it('scrolls just far enough to show a row, clear of the bar and the foot', () => {
  render(page(Array.from({ length: 30 }, (_, i) => `r${i}`)));
  const to = (index: number, scrolled: number) => {
    Object.assign(LIST_STUB, { scrolled, scrolledTo: null });
    bringRowIntoView(ref.current!, index, BAR);
    return LIST_STUB.scrolledTo;
  };
  expect(to(1, 0)).toBeNull(); // In view already.
  expect(to(1, 1500)).toBe(200 + 80 - BAR); // Above: under the bar.
  expect(to(10, 0)).toBe(200 + 800 + 80 + 32 - 700); // Below: over the foot.
});

it('asks the phone where the rows are, not what the list remembers', () => {
  // The page's head grew by a line (24) as the list took no scroll events: it still counts with that scroll.
  const view = (y: number, height: number, width = 360) => ({ measureInWindow: (then: (x: number, y: number, w: number, h: number) => void) => then(0, y, width, height) });
  const list = (scroller: unknown) => ({ getFirstItemOffset: () => 224, getAbsoluteLastScrollOffset: () => 24, getNativeScrollRef: () => scroller }) as unknown as FlashListRef<string>;
  expect(rowsTop(list(view(10, 700)), view(130, 104))).toBe(224);
  // Off the screen nothing has a size, so the list's word is all there is.
  expect(rowsTop(list(view(0, 0, 0)), view(0, 0, 0))).toBe(200);
  expect(rowsTop(list(null), null)).toBe(200);
});
