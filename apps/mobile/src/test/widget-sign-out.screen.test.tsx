// The widget sits on the launcher, where anyone can read it. It once kept the
// household's to-dos after a sign-out, since nothing cleared its saved rows.
import * as React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { WIDGET_SNAPSHOT_KEY } from '@homeup/core';

const st = vi.hoisted(() => ({
  cache: { group: null as { id: string } | null, currentUserId: null as string | null, userSettings: null, loading: true },
  saved: new Map<string, string>(),
  drawn: [] as { items: unknown[]; summary: { openTodoCount: number } }[],
}));
vi.mock('@/lib/data-cache', () => ({ useDataCache: () => st.cache }));
vi.mock('expo-sqlite/kv-store', () => ({
  SQLiteStorage: class {
    getItemSync = (key: string) => st.saved.get(key) ?? null;
    setItemSync = (key: string, value: string) => void st.saved.set(key, value);
    removeItemSync = (key: string) => void st.saved.delete(key);
  },
}));
vi.mock('@/widgets/TasksWidget', () => ({ tasksWidgetRepresentation: (props: unknown) => props }));
vi.mock('react-native-android-widget', () => ({
  requestWidgetUpdate: async (r: { renderWidget: () => (typeof st.drawn)[number] }) => void st.drawn.push(r.renderWidget()),
}));

import { useWidgetSync } from '@/widgets/use-widget-sync';
import '@/lib/legend/environment';
import '@/lib/use-save-settings';

function WidgetSync() {
  useWidgetSync();
  return null;
}

const ROWS = JSON.stringify({ version: 1, items: [{ id: 't1', title: 'Just me: book the doctor' }], groceries: [], summary: {} });

beforeEach(() => {
  st.saved = new Map([[WIDGET_SNAPSHOT_KEY, ROWS]]);
  st.drawn = [];
});

async function draw(...steps: (typeof st.cache)[]) {
  st.cache = steps[0];
  const app = render(<WidgetSync />);
  for (const step of steps.slice(1)) {
    st.cache = step;
    await act(async () => app.rerender(<WidgetSync />));
  }
  app.unmount();
}

const signedIn = { group: { id: 'g1' }, currentUserId: 'me', userSettings: null, loading: false };
const signedOut = { group: null, currentUserId: null, userSettings: null, loading: false };

it('empties the widget once nobody is signed in', async () => {
  await draw(signedIn, signedOut);
  expect(st.saved.has(WIDGET_SNAPSHOT_KEY)).toBe(false);
  expect(st.drawn).toHaveLength(1);
  expect(st.drawn[0]).toMatchObject({ items: [], groceries: [], summary: { openTodoCount: 0, bills: [] } });
});

it('keeps the rows while the app starts and the household still loads', async () => {
  await draw({ ...signedOut, loading: true }, signedIn);
  expect(st.saved.get(WIDGET_SNAPSHOT_KEY)).toBe(ROWS);
  expect(st.drawn).toEqual([]);
});
