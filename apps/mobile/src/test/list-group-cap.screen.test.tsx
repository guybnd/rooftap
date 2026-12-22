// HOUP-1030 (speed rule 3): the shared list card shows core
// LIST_ROWS rows, then a "Show N more items" row; a press shows the rest. A
// list sets its own cap, or `cap={false}` (counted by list-caps.test.ts).
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { LIST_ROWS, setFocusReveal } from '@homeup/core';

const { ListGroup, ListItem, ListItemContent, ListItemTitle, ThemeProvider } = await import('@homeup/ui');

afterEach(cleanup);

const list = (n: number, cap?: number | false) => (
  <ThemeProvider themeId="pop-day">
    <ListGroup cap={cap}>
      {Array.from({ length: n }, (_, i) => (
        <ListItem key={i}>
          <ListItemContent>
            <ListItemTitle>{`Row ${i}`}</ListItemTitle>
          </ListItemContent>
        </ListItem>
      ))}
    </ListGroup>
  </ThemeProvider>
);

const shown = (text: string | null) => (text?.match(/Row \d+/g) ?? []).length;

describe('the list card cap (HOUP-1030)', () => {
  it('shows every row of a short list', () => {
    const r = render(list(LIST_ROWS));
    expect(shown(r.container.textContent)).toBe(LIST_ROWS);
    expect(r.queryByText(/Show \d+ more/)).toBeNull();
  });

  it('cuts a long list, and shows the rest on Show more', async () => {
    const r = render(list(LIST_ROWS + 7));
    expect(shown(r.container.textContent)).toBe(LIST_ROWS);
    await act(async () => {
      fireEvent.click(r.getByText('Show 7 more items'));
    });
    expect(shown(r.container.textContent)).toBe(LIST_ROWS + 7);
    expect(r.queryByText(/Show \d+ more/)).toBeNull();
  });

  it('takes its own cap, or none', () => {
    const own = render(list(5, 3));
    expect(shown(own.container.textContent)).toBe(3);
    expect(own.getByText('Show 2 more items')).toBeTruthy();
    cleanup();
    const all = render(list(LIST_ROWS + 5, false));
    expect(shown(all.container.textContent)).toBe(LIST_ROWS + 5);
  });

  it('shows every row while a focus link opens, and keeps them after', () => {
    const r = render(list(LIST_ROWS + 4));
    expect(shown(r.container.textContent)).toBe(LIST_ROWS);
    act(() => setFocusReveal('row-28'));
    expect(shown(r.container.textContent)).toBe(LIST_ROWS + 4);
    act(() => setFocusReveal(null));
    expect(shown(r.container.textContent)).toBe(LIST_ROWS + 4);
  });
});
