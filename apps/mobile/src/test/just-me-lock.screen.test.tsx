// HOUP-1060: a "Just me" row shows a lock by its title in Pop, on every row that uses the
// shared ListItemTitle (Home's to-do row once showed none). Runs the real
// ListItem on react-native-web.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ListItem, ListItemContent, ListItemTitle, ThemeProvider } from '@homeup/ui';

// The icon set draws nothing here (lucide is stubbed), so the lock is a plain labelled box.
vi.mock('../../../../packages/ui/src/icons', async (importOriginal) => {
  const { View } = await import('react-native');
  return { ...(await importOriginal<object>()), Lock: (p: { accessibilityLabel?: string }) => <View accessibilityLabel={p.accessibilityLabel} /> };
});

afterEach(cleanup);

function row(themeId: 'pop-day' | 'ember-day', justMe: boolean) {
  render(
    <ThemeProvider themeId={themeId}>
      <ListItem>
        <ListItemContent>
          <ListItemTitle justMe={justMe}>Book the dentist</ListItemTitle>
        </ListItemContent>
      </ListItem>
    </ThemeProvider>
  );
}

describe('the Just me lock on a row title', () => {
  it('shows by the title of a Just me row in Pop', () => {
    row('pop-day', true);
    expect(document.querySelector('[aria-label="Just me"]')).not.toBeNull();
  });

  it('leaves the lock to the picker outside Pop', () => {
    row('ember-day', true);
    expect(document.querySelector('[aria-label="Just me"]')).toBeNull();
  });

  it('is absent on a shared row', () => {
    row('pop-day', false);
    expect(document.querySelector('[aria-label="Just me"]')).toBeNull();
  });
});
