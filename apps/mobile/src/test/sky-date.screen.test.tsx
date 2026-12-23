// The date under "to do today" follows the household's region (HOUP-1146). Web twin: app/home/sky-date.test.tsx.
import * as React from 'react';
import { afterEach, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from '@homeup/ui';
import { setAppLocaleRegion } from '@homeup/core';
import { PopHeaderDate } from '@/features/home/sky';

afterEach(() => setAppLocaleRegion(null));

it.each([
  ['AU', 'Fri, 11 Dec'],
  ['US', 'Fri, Dec 11'],
])('a home in %s reads %s', (region, label) => {
  setAppLocaleRegion(region);
  render(
    <ThemeProvider themeId="pop-day">
      <PopHeaderDate now={new Date(2026, 11, 11, 9)} />
    </ThemeProvider>,
  );
  expect(screen.getByText(label)).toBeTruthy();
});
