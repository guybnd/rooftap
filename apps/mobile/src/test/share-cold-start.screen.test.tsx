// A photo shared to the app while it is closed: the share is read before the
// household has loaded. It waits, rather than say "Sign in first" and drop the photo.
import * as React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';

const st = vi.hoisted(() => ({
  cache: { group: null as { id: string } | null, loading: true },
  reset: vi.fn(),
  message: vi.fn(),
  saved: [] as string[],
}));
vi.mock('@/lib/data-cache', () => ({ useDataCache: () => st.cache }));
vi.mock('@/lib/platform/share-intent', () => ({
  useShareIntent: () => ({
    hasShareIntent: true,
    shareIntent: { type: 'media', webUrl: null, files: [{ path: 'file:///bill.jpg', mimeType: 'image/jpeg', fileName: 'bill.jpg' }] },
    resetShareIntent: st.reset,
  }),
}));
vi.mock('@/components/documents/capture-flow', () => ({
  CaptureFlow: (p: { initialShare?: { files: { uri: string }[] } }) => {
    st.saved = p.initialShare?.files.map((f) => f.uri) ?? [];
    return null;
  },
}));
vi.mock('@homeup/ui', async () => {
  const { stubModule } = await import('./stub-module');
  return stubModule({
    SheetPresence: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <>{children}</> : null),
    toast: { message: st.message, error: () => {} },
  });
});

import { ShareIntentHandler } from '@/components/share-intent-handler';

beforeEach(() => {
  st.cache = { group: null, loading: true };
  st.saved = [];
  vi.clearAllMocks();
});

async function openCold() {
  const app = render(<ShareIntentHandler />);
  await act(async () => {});
  expect(st.message).not.toHaveBeenCalled();
  expect(st.reset).not.toHaveBeenCalled();
  return async (cache: typeof st.cache) => {
    st.cache = cache;
    await act(async () => app.rerender(<ShareIntentHandler />));
  };
}

it('saves a photo shared to the closed app once the household has loaded', async () => {
  const load = await openCold();
  await load({ group: { id: 'g1' }, loading: false });
  expect(st.saved).toEqual(['file:///bill.jpg']);
  expect(st.message).not.toHaveBeenCalled();
  expect(st.reset).toHaveBeenCalledTimes(1);
});

it('asks for a sign in once loading ends with no household', async () => {
  const load = await openCold();
  await load({ group: null, loading: false });
  expect(st.message).toHaveBeenCalledWith('Sign in first, then reopen the share to add this.');
});
