// HOUP-742: a long title in an item sheet wraps and reads from its first
// word. As a one-line field it opened scrolled to its end, so the sheet
// showed "tment ... keys again". Runs the real ItemSheet on react-native-web,
// where a one-line TextInput is an <input> and a wrapping one a <textarea>.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ItemSheet, PropertyRows, ThemeProvider } from '@homeup/ui';

afterEach(cleanup);

const LONG = 'Mail the apartment people about the keys again before the weekend';

function sheet(mode: 'add' | 'edit', onTitleChange = vi.fn()) {
  render(
    <ThemeProvider themeId="pop-day">
      <ItemSheet
        open
        onOpenChange={() => {}}
        mode={mode}
        heading="To-do"
        title={LONG}
        onTitleChange={onTitleChange}
        titlePlaceholder="What needs doing?"
        onSubmit={() => {}}
      >
        <PropertyRows>{null}</PropertyRows>
      </ItemSheet>
    </ThemeProvider>
  );
  return onTitleChange;
}

describe('the item sheet title', () => {
  it.each(['edit', 'add'] as const)('wraps instead of scrolling to its end (%s)', (mode) => {
    // React warns that a textarea takes `value`; the field passes spans so title words can light up.
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
    sheet(mode);
    const field = document.querySelector('[aria-label="To-do"]');
    expect(field?.tagName).toBe('TEXTAREA');
    warn.mockRestore();
  });

  it('keeps a title on one line: a pasted line break becomes a space', async () => {
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onTitleChange = sheet('edit');
    const field = document.querySelector('[aria-label="To-do"]') as HTMLTextAreaElement;
    await act(async () => void fireEvent.change(field, { target: { value: 'Mail the landlord\nabout keys' } }));
    expect(onTitleChange).toHaveBeenLastCalledWith('Mail the landlord about keys');
    warn.mockRestore();
  });
});
