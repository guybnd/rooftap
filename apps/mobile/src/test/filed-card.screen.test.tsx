// HOUP-1062: the phone Filed card shows every file of a batch with its own
// guesses and suggestions, and each control does its one thing.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@homeup/ui';
import { LIST_ROWS } from '@homeup/core';
const push = vi.fn();
vi.mock('expo-router', () => ({ useRouter: () => ({ push }) }));

import { FiledCard } from '@/components/documents/filed-card';

type Card = React.ComponentProps<typeof FiledCard>['card'];

const entry = (n: number, suggestions: unknown[] = []) => ({
  file: { docId: `d${n}`, filename: `scan-${n}.pdf`, plain: { title: `scan-${n}`, docType: 'other', folderId: null }, reading: false },
  row: { id: `d${n}`, title: `Policy ${n}`, filename: `scan-${n}.pdf`, doc_type: 'insurance' },
  chips: [
    { kind: 'type', label: 'Insurance', set: true },
    { kind: 'folder', label: 'Folder', set: false },
  ],
  suggestions,
  actions: [] as string[],
  done: [] as unknown[],
  busy: null as string | null,
  asking: false,
});
const reminder = (index: number, label: string) => ({ kind: 'reminder', label, date: '2027-01-01', amount: null, target: null, index });

function show(entries: ReturnType<typeof entry>[], over: Record<string, unknown> = {}, themeId: 'pop-day' | 'pop-night' = 'pop-day') {
  const card = {
    open: true,
    title: `Filed ${entries.length} files`,
    entries,
    reading: 0,
    suggestionCount: entries.reduce((n, e) => n + e.suggestions.length, 0),
    take: vi.fn(),
    act: vi.fn(),
    dismiss: vi.fn(),
    acceptAll: vi.fn(),
    undo: vi.fn(),
    looksRight: vi.fn(),
    canUndo: true,
    canTell: true,
    told: [] as unknown[],
    tell: vi.fn(),
    undoTold: vi.fn(),
    ...over,
  };
  const onChip = vi.fn();
  render(
    <ThemeProvider themeId={themeId}>
      <FiledCard card={card as unknown as Card} onChip={onChip} />
    </ThemeProvider>
  );
  return { card, onChip };
}
afterEach(cleanup);

describe('the phone Filed card', () => {
  it('shows nothing while closed', () => {
    show([entry(1)], { open: false });
    expect(screen.queryByText('Policy 1')).toBeNull();
  });

  it('shows each file with its new name, its own name and its chips', () => {
    const { onChip } = show([entry(1)]);
    expect(screen.getByText('Policy 1')).toBeTruthy();
    expect(screen.getByText('scan-1.pdf')).toBeTruthy();
    fireEvent.click(screen.getByText('+ Folder'));
    expect(onChip).toHaveBeenCalledWith('d1', 'folder');
  });

  it('keeps every suggestion of every file in a batch, with Accept all', () => {
    const { card } = show([entry(1, [reminder(0, 'Remind you in May')]), entry(2, [reminder(0, 'Remind you in June')])]);
    expect(screen.getByText('Remind you in May')).toBeTruthy();
    expect(screen.getByText('Remind you in June')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Add')[1]);
    expect(card.take).toHaveBeenCalledWith(card.entries[1], card.entries[1].suggestions[0]);
    fireEvent.click(screen.getAllByLabelText('Dismiss')[0]);
    expect(card.dismiss).toHaveBeenCalledWith(card.entries[0], card.entries[0].suggestions[0]);
    fireEvent.click(screen.getByText('Accept all 2'));
    expect(card.acceptAll).toHaveBeenCalledTimes(1);
  });

  it('Undo and Looks right do their one thing', () => {
    const { card } = show([entry(1)]);
    fireEvent.click(screen.getByText('Undo'));
    expect(card.undo).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Looks right'));
    expect(card.looksRight).toHaveBeenCalledTimes(1);
  });

  it('a shared picture can become a cost, a grocery bill or a listing in one tap', () => {
    const { card } = show([{ ...entry(1), actions: ['cost', 'grocery', 'listing'] }]);
    for (const [label, kind] of [['Cost', 'cost'], ['Grocery bill', 'grocery'], ['Listing', 'listing']]) {
      fireEvent.click(screen.getByText(label));
      expect(card.act).toHaveBeenLastCalledWith('d1', kind);
    }
  });

  it('says what was added and opens it', () => {
    show([{ ...entry(1), done: [{ kind: 'cost', id: 'c1', amount: 12340 }] }]);
    expect(screen.getByText(/^Added to Costs, .*123/)).toBeTruthy();
    fireEvent.click(screen.getByText('Open'));
    expect(push).toHaveBeenCalledWith('/costs');
  });

  it('one file at night: the card stays a dark panel, with light text on its chips', () => {
    show([entry(1)], {}, 'pop-night');
    const label = screen.getByText('Insurance');
    expect(label.style.color).toBe('');
    expect(label.parentElement!.style.backgroundColor).not.toBe('rgb(255, 255, 255)');
  });

  it('tells Rooftap what is typed, and shows each change with its own Undo', () => {
    const { card } = show([entry(1)], {
      told: [{ id: 't1', text: 'x', state: 'done', reply: 'Done.', messageId: 'm', conversationId: 'c', held: false, changes: [{ tool: 'create_cost_item', module: 'costs', verb: 'added', id: 'c1', summary: 'Cost line Home insurance', href: '/costs', undo: { tool: 'delete_cost_item', args: {} } }] }],
    });
    fireEvent.change(screen.getByPlaceholderText('Tell Rooftap what to do with it'), { target: { value: 'add it to Costs' } });
    fireEvent.click(screen.getByLabelText('Send'));
    expect(card.tell).toHaveBeenCalledWith('add it to Costs');
    fireEvent.click(screen.getAllByText('Undo')[1]);
    expect(card.undoTold).toHaveBeenCalledWith('t1', 0);
    fireEvent.click(screen.getByText('Cost line Home insurance'));
    expect(push).toHaveBeenCalledWith('/costs');
  });

  it('its send button is the square in the theme primary, not the round lemon sticker', () => {
    show([entry(1)], {}, 'pop-night');
    const html = screen.getByLabelText('Send').outerHTML;
    expect(html).toContain('border-top-left-radius: 14px');
    expect(html).not.toContain('radius: 999');
    expect(html).toContain('background-color: rgb(255, 127, 192)');
  });

  it('with no Assistant says how to get names from the contents, and has no line', () => {
    show([entry(1)], { canTell: false });
    expect(screen.queryByPlaceholderText(/^Tell Rooftap/)).toBeNull();
    expect(screen.getByText(/^Turn on the Assistant/)).toBeTruthy();
  });

  it('caps a big batch and shows the rest on Show more', () => {
    show(Array.from({ length: LIST_ROWS + 3 }, (_, i) => entry(i + 1)));
    expect(screen.queryByText(`Policy ${LIST_ROWS + 1}`)).toBeNull();
    fireEvent.click(screen.getByText('Show 3 more'));
    expect(screen.getByText(`Policy ${LIST_ROWS + 3}`)).toBeTruthy();
  });
});
