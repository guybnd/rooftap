// The close X of the shared form sheet belongs to the header. Placed by a fixed
// offset from the top of the sheet, it sat on the first field whenever the
// header was only a title ("Change password").
import * as React from 'react';
import { expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ItemFormSheet, Text, ThemeProvider } from '@homeup/ui';

it('sits in the header, beside the title, and closes the sheet', () => {
  const closed: boolean[] = [];
  render(
    <ThemeProvider themeId="pop-night">
      <ItemFormSheet open onOpenChange={(open) => closed.push(open)} title="Change password" onSubmit={() => {}}>
        <Text>First field</Text>
      </ItemFormSheet>
    </ThemeProvider>,
  );
  const header = screen.getByText('Change password').parentElement!;
  const x = screen.getAllByLabelText('Close').find((el) => header.contains(el));
  expect(x, 'the X is inside the header').toBeTruthy();
  expect(header.contains(screen.getByText('First field'))).toBe(false);
  fireEvent.click(x!);
  expect(closed).toEqual([false]);
});
