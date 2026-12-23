// HOUP-1118: the tab bar, which is up for as long as the app is, saves the
// lists of pages nobody opened, and only while nobody uses the app.
import { expect, it, vi } from 'vitest';
import { appIdle } from '@/components/nav/tab-warmup';
import { PrimaryTabBar } from '@/components/nav/primary-tab-bar';
import { SAVE_LISTS_PHONE } from '@homeup/core';
import { renderScreen } from './render-screen';

const save = vi.hoisted(() => vi.fn());
vi.mock('@homeup/core', async (original) => ({ ...(await original<object>()), useSaveEveryList: save }));

it('the tab bar starts the saving for its household', async () => {
  const r = await renderScreen(PrimaryTabBar, {});
  expect(save).toHaveBeenLastCalledWith(expect.stringMatching(/^group-/), { ...SAVE_LISTS_PHONE, idle: appIdle });
  r.unmount();
});
