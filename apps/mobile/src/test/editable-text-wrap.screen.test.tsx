// Tapping a to-do title on Tasks starts an inline rename. As a one-line field
// it showed only the end of a long title, the same clipping as the item sheet
// (HOUP-742). The shared EditableText now wraps a one-line text field, so it
// reads from its first word. Runs the real component on react-native-web,
// where a one-line TextInput is an <input> and a wrapping one a <textarea>.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { EditableText, ThemeProvider } from '@homeup/ui';

afterEach(cleanup);

const LONG = 'Email the building manager about the spare keys and the parking remote again';

function field(props: Partial<React.ComponentProps<typeof EditableText>> = {}) {
  const onCommit = vi.fn();
  render(
    <ThemeProvider themeId="pop-day">
      <EditableText value={LONG} onCommit={onCommit} editing accessibilityLabel="Title" {...props} />
    </ThemeProvider>
  );
  return { onCommit, el: document.querySelector('[aria-label="Title"]') as HTMLTextAreaElement };
}

describe('inline rename', () => {
  it('wraps a long title instead of scrolling to its end', () => {
    expect(field().el.tagName).toBe('TEXTAREA');
  });

  it('keeps the title on one line: a pasted line break becomes a space', async () => {
    const { el, onCommit } = field();
    await act(async () => void fireEvent.change(el, { target: { value: 'Mail the landlord\nabout keys' } }));
    await act(async () => void fireEvent.blur(el));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith('Mail the landlord about keys');
  });

  it('commits once when Return submits and the field then blurs', async () => {
    const { el, onCommit } = field();
    await act(async () => void fireEvent.change(el, { target: { value: 'Mail the landlord' } }));
    await act(async () => void fireEvent.keyDown(el, { key: 'Enter', code: 'Enter', keyCode: 13 }));
    await act(async () => void fireEvent.blur(el));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith('Mail the landlord');
  });

  it('leaves a number field on one line', () => {
    expect(field({ keyboardType: 'decimal-pad' }).el.tagName).toBe('INPUT');
  });
});
