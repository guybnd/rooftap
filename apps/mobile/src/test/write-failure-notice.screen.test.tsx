// The phone says when the server refused a change. It said nothing: the row
// stayed on the phone and looked shared with everyone.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { dismissWriteFailures, reportWriteFailure } from '@homeup/core';
import { ThemeProvider } from '@homeup/ui';
import { OfflineBanner } from '@/components/offline-banner';

afterEach(() => {
  cleanup();
  dismissWriteFailures();
});

const open = () =>
  render(
    <ThemeProvider themeId="ember-day">
      <OfflineBanner />
    </ThemeProvider>,
  );

describe('the notice about a refused change', () => {
  it('shows in plain words, and Dismiss takes it away', () => {
    const { container } = open();
    expect(container.textContent).toBe('');
    act(() => reportWriteFailure('household_tasks', 't1', { message: 'new row violates row-level security policy for table "household_tasks"' }));
    expect(container.textContent).toContain("A change in Tasks & Reminders couldn't be saved. Others can't see it.");
    expect(container.textContent).not.toContain('row-level security');
    act(() => {
      fireEvent.click(screen.getByText('Dismiss'));
    });
    expect(container.textContent).toBe('');
  });
});
