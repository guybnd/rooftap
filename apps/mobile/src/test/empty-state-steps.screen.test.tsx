// HOUP-815: on an empty page in the Pop look the "Try" group was centred, so it
// took the width of its tiles and its words were cut off. It fills the page; a
// button in the same place stays centred at its own width.
import * as React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ListChecks } from '@homeup/ui/src/icons';
import type { ThemeId } from '@homeup/core';

vi.mock('@/lib/tab-routes', () => ({ useOpenRoute: () => () => {} }));

const { EmptyState, ThemeProvider } = await import('@homeup/ui');
const { FirstSteps } = await import('@/components/first-steps');

afterEach(cleanup);

it.each<ThemeId>(['pop-day', 'pop-night'])('%s: the first steps are as wide as the page', (themeId) => {
  const r = render(
    <ThemeProvider themeId={themeId}>
      <EmptyState icon={ListChecks} title="Nothing to do yet" description="Jobs land here.">
        <FirstSteps moduleId="household" add={{ label: 'Add a to-do', onPress: () => {} }} />
      </EmptyState>
    </ThemeProvider>,
  );
  const group = r.getByText('Try').parentElement!;
  expect(getComputedStyle(group).alignSelf).toBe('stretch');
  const slot = getComputedStyle(group.parentElement!);
  expect([slot.alignSelf, slot.alignItems]).toEqual(['stretch', 'center']);
});
