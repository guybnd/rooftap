// Where a signed-in start opens: "Open on launch" in Settings, else Home.
import * as React from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { resetModulesStore, setModuleRows } from '@homeup/core';

const kept = vi.hoisted(() => ({ snapshot: null as { userSettings: { default_section: string | null } } | null, signedIn: true }));
const opened = vi.hoisted(() => [] as string[]);

vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    opened.push(href);
    return null;
  },
}));
vi.mock('@/lib/boot-gate', () => ({ takeBootGate: async () => ({ server: {}, signedIn: kept.signedIn }) }));
vi.mock('@/lib/boot-timeline', () => ({ BootMark: () => null, discardBoot: () => {} }));
vi.mock('@/lib/legend/data-cache-snapshot', () => ({ readDataCacheSnapshot: () => kept.snapshot }));

const { default: Index } = await import('@/app/index');

const opens = async () => {
  opened.length = 0;
  await act(async () => void render(<Index />));
  return opened.at(-1);
};

afterEach(() => {
  kept.snapshot = null;
  kept.signedIn = true;
  resetModulesStore();
});

it('opens the tile picked in Open on launch', async () => {
  kept.snapshot = { userSettings: { default_section: 'recipes' } };
  expect(await opens()).toBe('/recipes');
});

it('opens Home when nothing was picked, or the tile was switched off since', async () => {
  expect(await opens()).toBe('/home');
  kept.snapshot = { userSettings: { default_section: 'recipes' } };
  setModuleRows([{ group_id: 'g', module_id: 'recipes', enabled: false, updated_by: null, updated_at: '' }]);
  expect(await opens()).toBe('/home');
});

it('opens sign-in when nobody is signed in', async () => {
  kept.signedIn = false;
  kept.snapshot = { userSettings: { default_section: 'recipes' } };
  expect(await opens()).toBe('/login');
});
