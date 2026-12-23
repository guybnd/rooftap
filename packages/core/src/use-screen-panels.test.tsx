// @vitest-environment jsdom
// Every page with "Choose panels" saves through this hook, so a refused save
// has to put the stored choice back here, once for all of them.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ScreenPanel } from './screen-panels';

const { save, server } = vi.hoisted(() => ({ save: vi.fn(), server: vi.fn() }));
vi.mock('./modules-store', () => ({ useModules: () => ({ server }) }));
vi.mock('./use-user-setting', () => ({ useSaveUserSettings: () => save }));

const { useSavedScreenPanels } = await import('./use-screen-panels');

const panels = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] as unknown as readonly ScreenPanel[];
const saver = { client: vi.fn(), refresh: vi.fn() };
const hideA = async () => {
  const { result } = renderHook(() => useSavedScreenPanels('care', panels, null, saver));
  await act(async () => result.current.panels.toggle('a'));
  return result.current.panels.shown('a');
};

beforeEach(() => {
  save.mockReset().mockResolvedValue(true);
  server.mockReset().mockReturnValue(true);
});

it('keeps a choice that was saved', async () => {
  expect(await hideA()).toBe(false);
  expect(save).toHaveBeenCalledWith({ screen_panels: { care: expect.anything() } });
});

it('puts the stored choice back when the save is refused', async () => {
  save.mockResolvedValue(false);
  expect(await hideA()).toBe(true);
});

it('keeps the choice for this visit on a server without the column', async () => {
  server.mockReturnValue(false);
  expect(await hideA()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});
