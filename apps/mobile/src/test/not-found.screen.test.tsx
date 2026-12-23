// An address with no screen behind it offers a way back to Home.
import * as React from 'react';
import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@homeup/ui';
import { NOT_FOUND } from '@homeup/core';

const replace = vi.fn();
vi.mock('expo-router', () => ({ useRouter: () => ({ replace }) }));

import NotFound from '@/app/+not-found';

it('says so and goes Home on a tap', () => {
  render(
    <ThemeProvider themeId="pop-night">
      <NotFound />
    </ThemeProvider>,
  );
  expect(screen.getByText(NOT_FOUND.title)).toBeTruthy();
  fireEvent.click(screen.getByText(NOT_FOUND.action));
  expect(replace).toHaveBeenCalledWith('/home');
});
