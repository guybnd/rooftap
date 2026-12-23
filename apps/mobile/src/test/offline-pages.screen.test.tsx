// HOUP-1116: with the server out of reach a tab screen that has nothing saved
// on this phone says so. It used to breathe its loading shape for ever, because
// a store only counts as loaded once the server has answered. Every screen
// folder under (tabs) is covered, a new one too.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOT_SAVED_YET, OFFLINE_NOTES, SKELETON, getStoreEnvironment, resetReachForTests, setDeviceOnline } from '@homeup/core';
import { renderScreen } from './render-screen';
import { screenState } from './screen-state';

vi.mock('./fake-supabase', async (original) => {
  const real = await original<typeof import('./fake-supabase')>();
  // A server that never answers.
  const waiting: unknown = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? () => new Promise(() => {}) : () => waiting) });
  return { ...real, fakeSupabase: (tables: never) => ({ ...real.fakeSupabase(tables), from: () => waiting, rpc: () => waiting }) };
});

// @ts-expect-error Vite's own; the app's types do not include it.
const screens: Record<string, () => Promise<{ default: React.ComponentType }>> = import.meta.glob('../app/?tabs?/*/index.tsx');
const folders = readdirSync(path.resolve(__dirname, '../app/(tabs)'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

/** Screens that draw something of their own before any list arrives. */
const DRAWS_ANYWAY: Record<string, string> = {
  home: 'the dashboard; its lists are read and saved right after sign-in, which needs a connection itself',
  assistant: 'the start page with ideas to ask; it says that it needs a connection (below)',
};

// @ts-expect-error As above.
const details: Record<string, () => Promise<{ default: React.ComponentType }>> = import.meta.glob('../app/**/[[]*.tsx');
const detailName = (file: string) => file.replace('../app/', '').replace('.tsx', '');

/** Pages about one record that do not read it from a synced list. */
const NOT_A_LIST_RECORD: Record<string, string> = {
  'settings/[key]': 'settings, nothing to load',
  'assistant/[id]': 'one chat, read from the server; it says that it needs a connection (offline-note.tsx)',
  'shopper/scout/[id]': 'one Scout run, read from the server; HOUP-1117 keeps it',
};

const open = async (folder: string) => show((await screens[`../app/(tabs)/${folder}/index.tsx`]()).default);

async function show(Screen: React.ComponentType) {
  const view = await renderScreen(Screen, { modules: folders });
  await act(async () => {
    await new Promise((r) => setTimeout(r, SKELETON.showAfterMs + 30));
  });
  return view;
}

it('every exception is a real screen', () => {
  expect(Object.keys(DRAWS_ANYWAY).filter((f) => !folders.includes(f))).toEqual([]);
});

describe('a tab screen with nothing saved, offline', () => {
  beforeEach(() => setDeviceOnline(false));
  afterEach(() => resetReachForTests());

  it.each(folders.filter((f) => !DRAWS_ANYWAY[f]))('%s says it is not saved here', async (folder) => {
    const view = await open(folder);
    expect(view.text()).toContain(NOT_SAVED_YET.title);
    view.unmount();
  });
});

// A page about one record said "not found" for a record this phone simply
// does not hold yet, offline and also on a slow connection.
describe('a page about one record this phone does not hold', () => {
  beforeEach(() => void (screenState.params = { id: 'missing' }));
  afterEach(() => {
    screenState.params = undefined;
    resetReachForTests();
  });
  const names = Object.keys(details).map(detailName);

  it('covers the real pages', () => {
    expect(names).toContain('recipes/cook/[id]');
    expect(Object.keys(NOT_A_LIST_RECORD).filter((n) => !names.includes(n))).toEqual([]);
  });

  it.each(names.filter((n) => !NOT_A_LIST_RECORD[n]))('%s says so, and never "not found"', async (name) => {
    const { default: Screen } = await details[`../app/${name}.tsx`]();
    const view = await show(Screen);
    // The server has not answered yet.
    expect(view.text()).not.toMatch(/not found/i);
    await act(async () => setDeviceOnline(false));
    expect(view.text()).toContain(NOT_SAVED_YET.title);
    view.unmount();
  });
});

describe('a list that is empty and saved', () => {
  afterEach(() => resetReachForTests());

  it('draws offline, and stays drawn when the connection returns', async () => {
    const saved = vi.spyOn(getStoreEnvironment().keyValue, 'getItem').mockImplementation((key) => (key.startsWith('legend:saved:') ? '1:empty' : null));
    setDeviceOnline(false);
    const view = await open('contacts');
    expect(view.text()).toContain('Nothing here yet');
    await act(async () => setDeviceOnline(true));
    expect(view.text()).toContain('Nothing here yet');
    view.unmount();
    saved.mockRestore();
  });
});

// A page or feature that cannot work without the server says so, in words, on the page (HOUP-1119).
describe('what needs a connection says so', () => {
  afterEach(() => resetReachForTests());

  it('the Assistant, only while the server is out of reach', async () => {
    const view = await open('assistant');
    expect(view.text()).not.toContain(OFFLINE_NOTES.assistant);
    await act(async () => setDeviceOnline(false));
    expect(view.text()).toContain(OFFLINE_NOTES.assistant);
    view.unmount();
  });

  it('the Shopper, for its price checks', async () => {
    const saved = vi.spyOn(getStoreEnvironment().keyValue, 'getItem').mockImplementation((key) => (key.startsWith('legend:saved:') ? '1:empty' : null));
    setDeviceOnline(false);
    const view = await open('shopper');
    expect(view.text()).toContain(OFFLINE_NOTES.prices);
    view.unmount();
    saved.mockRestore();
  });
});
