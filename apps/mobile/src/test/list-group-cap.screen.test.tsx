// HOUP-1030 (speed rule 3): the shared list card shows core
// LIST_ROWS rows, then a "Show N more items" row; a press shows the rest. A
// list sets its own cap, or `cap={false}` (counted by list-caps.test.ts).
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { LIST_ROWS, setFocusReveal } from '@homeup/core';
import { row } from './rows';

const { ChecklistItemList, ListGroup, ListItem, ListItemContent, ListItemTitle, Text, ThemeProvider } = await import('@homeup/ui');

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

  it('keeps its footer row under Show more, and out of the count (HOUP-1038)', () => {
    const r = render(
      <ThemeProvider themeId="pop-day">
        <ListGroup cap={3} footer={<Text>Add card</Text>}>
          {Array.from({ length: 5 }, (_, i) => (
            <Text key={i}>{`Row ${i}`}</Text>
          ))}
        </ListGroup>
      </ThemeProvider>,
    );
    expect(r.container.textContent).toMatch(/Row 2Show 2 more itemsAdd card$/);
  });

  it('takes its own cap, or none', () => {
    const own = render(list(5, 3));
    expect(shown(own.container.textContent)).toBe(3);
    expect(own.getByText('Show 2 more items')).toBeTruthy();
    cleanup();
    const all = render(list(LIST_ROWS + 5, false));
    expect(shown(all.container.textContent)).toBe(LIST_ROWS + 5);
  });

  it('shows a checklist item just added past the cut, and still offers the rest', async () => {
    const item = (i: number, label = `Row ${i}`) => row('checklist_task_items', { id: `i${i}`, checklist_id: 'c1', label, order: i, is_done: false });
    function Checklist() {
      const [items, setItems] = React.useState(() => Array.from({ length: LIST_ROWS + 3 }, (_, i) => item(i)));
      return (
        <ThemeProvider themeId="pop-day">
          <ChecklistItemList
            checklist={row('checklists', { id: 'c1', title: 'Packing', type: 'packing' }) as never}
            orderedItems={items as never}
            variant="detail"
            viewPrefs={{ sortMode: 'manual', completedToBottom: true, collapsed: false, setCollapsed: () => {} } as never}
            onToggle={() => {}}
            onRename={() => {}}
            onReprice={() => {}}
            onDelete={() => {}}
            onAdd={(labels) => {
              const added = labels.map((label, k) => item(100 + k, label));
              setItems((v) => [...v, ...added]);
              return added as never;
            }}
          />
        </ThemeProvider>
      );
    }
    const r = render(<Checklist />);
    const box = r.container.querySelector('input, textarea')!;
    await act(async () => void fireEvent.change(box, { target: { value: 'Passport\n' } }));
    expect(r.container.textContent).toContain('Passport');
    expect(shown(r.container.textContent)).toBe(LIST_ROWS);
    expect(r.getByText('Show 3 more items')).toBeTruthy();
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
