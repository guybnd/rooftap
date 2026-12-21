// The shared sheet menu parts (packages/ui sheet-row.tsx) that the Checklists
// overflow menu, the Groceries quick menu and the Costs sheets draw their
// rows with: each one presses, names itself to a screen reader, and shows the
// current choice.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { Wallet } from '@homeup/ui/src/icons';
import { RowMenuItem, SheetBackRow, SheetLinkRow, SheetMenuItem, SheetMenuValue, ThemeProvider } from '@homeup/ui';
import type { ThemeId } from '@homeup/core';

afterEach(cleanup);

const inTheme = (node: React.ReactNode, themeId: ThemeId = 'pop-day') => render(<ThemeProvider themeId={themeId}>{node}</ThemeProvider>);

describe('sheet menu parts', () => {
  it('a menu item runs its action and marks the current choice', () => {
    const onPress = vi.fn();
    const view = inTheme(
      <>
        <SheetMenuItem label="Sort" trailing={<SheetMenuValue>Manual</SheetMenuValue>} onPress={onPress} />
        <SheetMenuItem label="A to Z" active onPress={() => {}} />
        <SheetMenuItem label="Delete list" danger disabled onPress={onPress} />
      </>,
    );
    fireEvent.click(view.getByText('Sort'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(view.getByText('Manual')).toBeTruthy();
    const items = view.getAllByRole('menuitem');
    expect(items).toHaveLength(3);
    // The current choice carries a tick after its label; a plain row has nothing after it.
    expect(items[1].children).toHaveLength(2);
    expect(items[2].children).toHaveLength(1);
    expect(items[2].getAttribute('aria-disabled')).toBe('true');
  });

  it('a back row and a link row press and show their text', () => {
    const back = vi.fn();
    const go = vi.fn();
    const view = inTheme(
      <>
        <SheetBackRow label="Sort" onPress={back} />
        <SheetLinkRow Icon={Wallet} label="Add income" hint="Pay or other money in." value="3" onPress={go} />
      </>,
    );
    fireEvent.click(view.getByLabelText('Back from Sort'));
    expect(back).toHaveBeenCalledTimes(1);
    expect(view.getByText('Pay or other money in.')).toBeTruthy();
    expect(view.getByText('3')).toBeTruthy();
    fireEvent.click(view.getByText('Add income'));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it.each<ThemeId>(['pop-day', 'ember-day'])('a row menu action renders in %s', (themeId) => {
    const run = vi.fn();
    const view = inTheme(<RowMenuItem action={{ id: 'edit', label: 'Edit', icon: 'edit', group: 'edit', run } as never} onPress={run} />, themeId);
    fireEvent.click(view.getByRole('menuitem'));
    expect(run).toHaveBeenCalledTimes(1);
  });
});
