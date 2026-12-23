// @vitest-environment jsdom
// Two switches changed one right after the other, and the server refuses the
// first one late. The panel then shows what the server has: the second change
// stays, and only the refused one goes back.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ connection: { last4: 'abcd', shared: true, shareMode: 'all', autoCosts: false, weeklyDigest: false } }));
const status = () => ({ allowed: true, canStore: true, connection: { ...server.connection } });
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

vi.mock('@/lib/up-bank-client', () => ({
  upBankApi: {
    status: async () => status(),
    save: async (patch: { autoCosts?: boolean }) => {
      if (patch.autoCosts) {
        await wait(20);
        throw new Error('Not now.');
      }
      await wait(5);
      Object.assign(server.connection, patch);
      return status();
    },
  },
}));
vi.mock('@homeup/core', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useModules: () => ({ server: () => true, isEnabled: () => true }),
}));
vi.mock('../../../../packages/core/src/modules-store', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useModules: () => ({ server: () => true, isEnabled: () => true }),
}));

import { UpBankSettings } from './up-bank-settings';

afterEach(cleanup);

it('keeps the second change when the first is refused after it', async () => {
  render(<UpBankSettings />);
  await act(() => wait(0));
  const files = screen.getByRole('switch', { name: /File joint payments/ });
  const digest = screen.getByRole('switch', { name: /Weekly money digest/ });
  fireEvent.click(files);
  fireEvent.click(digest);
  await act(() => wait(80));
  expect(server.connection).toMatchObject({ autoCosts: false, weeklyDigest: true });
  expect(files.getAttribute('aria-checked')).toBe('false');
  expect(digest.getAttribute('aria-checked')).toBe('true');
});
