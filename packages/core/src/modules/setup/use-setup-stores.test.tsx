// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { configureLocalPrefs } from '../../local-prefs';
import { useSetupStores } from './use-setup-list';

let answer: { data: unknown; error: { message: string } | null };
const getClient = () => ({ from: () => ({ select: () => ({ eq: () => ({ order: async () => answer }) }) }) }) as unknown as SupabaseClient;
const open = () => renderHook(() => useSetupStores('g', getClient));

beforeEach(() => {
  const kept = new Map<string, string>();
  configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
});
afterEach(() => {
  cleanup();
  configureLocalPrefs(null);
});

it('says that it could not load, not that there are no stores, and loads on a retry', async () => {
  answer = { data: null, error: { message: 'offline' } };
  const { result } = open();
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(result.current.loading).toBe(true);
  answer = { data: [{ id: 'a', name: 'Bunnings' }], error: null };
  await act(() => result.current.reload());
  expect(result.current).toMatchObject({ failed: false, loading: false, stores: [{ name: 'Bunnings' }] });
});

it('shows the stores this device last saw when the read fails', async () => {
  answer = { data: [{ id: 'a', name: 'Bunnings' }], error: null };
  const first = open();
  await waitFor(() => expect(first.result.current.loading).toBe(false));
  first.unmount();
  answer = { data: null, error: { message: 'offline' } };
  const { result } = open();
  await waitFor(() => expect(result.current.stores).toHaveLength(1));
  expect(result.current.failed).toBe(false);
});
