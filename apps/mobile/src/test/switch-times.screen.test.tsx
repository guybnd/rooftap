// Settings > About > Page switches: a tap on the tab bar is timed until its
// page settles, and the panel lists it (core switch-times.ts, lib/switch-times.ts).
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const { switchTapped, switchMounting, switchDrawn } = await import('../lib/switch-times');
const { SwitchTimesSettings } = await import('../features/settings/panels/switch-times-settings');

afterEach(cleanup);

describe('page switch timings', () => {
  it('lists nothing before a tap, then the tapped page once it settles', async () => {
    const view = render(<SwitchTimesSettings />);
    expect(view.queryByText('No switches yet')).not.toBeNull();
    let id = 0;
    act(() => {
      switchTapped('/groceries');
      id = switchMounting();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
      switchDrawn(id);
      await new Promise((r) => setTimeout(r, 600));
    });
    expect(view.queryByText('Groceries')).not.toBeNull();
    expect(view.queryByText(/^First visit\. Moved/)).not.toBeNull();
  });

  it('a page from an earlier tap does not mark a later switch drawn', async () => {
    let first = 0;
    act(() => {
      switchTapped('/costs');
      first = switchMounting();
      switchTapped('/recipes');
      switchMounting();
    });
    const view = render(<SwitchTimesSettings />);
    await act(async () => {
      switchDrawn(first);
      await new Promise((r) => setTimeout(r, 600));
    });
    // Recipes never drew, so it is still being timed (it gives up after 4 s): nothing is listed yet.
    expect(view.queryByText('Recipes')).toBeNull();
    await act(async () => void (await new Promise((r) => setTimeout(r, 3600))));
    expect(view.queryByText('Recipes')).not.toBeNull();
  });
});
