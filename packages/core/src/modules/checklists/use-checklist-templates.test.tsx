// @vitest-environment jsdom
// HOUP-1111: the templates page's list, starters and editor (core
// useChecklistTemplates), once for the phone and the web page.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getDialogs, resolveDialog } from '../../dialog-store';
import type { ChecklistTemplate, ChecklistTemplateItem } from '../../types';

const state = vi.hoisted(() => ({
  templates: [] as unknown[],
  items: [] as unknown[],
  loaded: true,
  t: { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() },
  i: { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() },
}));
vi.mock('../../data/stores', () => ({ checklistTemplates$: () => 'templates', checklistTemplateItems$: () => 'items' }));
vi.mock('../../data/create-group-store', () => ({ useReconnectSync: () => {}, useStoreHelpers: (s: string) => (s === 'templates' ? state.t : state.i) }));
vi.mock('../../data/use-rows', () => ({ useRows: (s: string) => (s === 'templates' ? state.templates : state.items) }));
vi.mock('../../data/use-store-loaded', () => ({ useStoreLoaded: () => state.loaded }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: () => true }) }));

const { useChecklistTemplates, useTemplateEditor } = await import('./use-checklist-templates');
const { STARTER_TEMPLATES } = await import('./checklists');

const tpl = (id: string, over: Partial<ChecklistTemplate> = {}) =>
  ({ id, group_id: 'g', title: id, default_type: 'plain', default_cadence_days: null, template_key: null, created_at: '2026-01-01', deleted: false, ...over }) as ChecklistTemplate;
const line = (id: string, template_id: string, order: number) =>
  ({ id, template_id, group_id: 'g', label: id, order, default_cost_cents: null, deleted: false }) as ChecklistTemplateItem;

/** A server that has these starters, deleted ones too. Null: no answer. */
function server(keys: string[] | null) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'not']) q[m] = () => q;
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve(keys ? { data: keys.map((template_key) => ({ template_key })), error: null } : { data: null, error: { message: 'offline' } }).then(ok);
  const client = { from: () => q } as unknown as SupabaseClient;
  return () => client;
}
const allKeys = STARTER_TEMPLATES.map((s) => s.key);
const open = async (getClient: () => SupabaseClient) => {
  const r = renderHook(() => useChecklistTemplates('g', 'me', getClient));
  await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  return r;
};

beforeEach(() => {
  vi.clearAllMocks();
  state.templates = [];
  state.items = [];
  state.loaded = true;
});

describe('starter templates', () => {
  it('writes the ones the household never had', async () => {
    await open(server(allKeys.slice(1)));
    expect(state.t.writeRow.mock.calls.map(([t]) => (t as ChecklistTemplate).template_key)).toEqual([allKeys[0]]);
  });

  it('never brings back one that was deleted: the device no longer holds it, the server does', async () => {
    state.templates = [];
    await open(server(allKeys));
    expect(state.t.writeRow).not.toHaveBeenCalled();
  });

  it('writes nothing before the device has its rows, or with no answer', async () => {
    state.loaded = false;
    await open(server([]));
    state.loaded = true;
    await open(server(null));
    expect(state.t.writeRow).not.toHaveBeenCalled();
  });
});

describe('the editor', () => {
  it('saves an edit: removed items go, kept ones move, new ones are added, blank ones are dropped', async () => {
    state.templates = [tpl('trip')];
    state.items = [line('b', 'trip', 1), line('a', 'trip', 0)];
    const page = await open(server(allKeys));
    expect(page.result.current.summary(state.templates[0] as ChecklistTemplate)).toBe('Plain · 2 items');
    act(() => page.result.current.edit('trip'));
    const { result: form } = renderHook(() => useTemplateEditor(page.result.current.editor!.props));
    expect(form.current.lines.map((l) => l.label)).toEqual(['a', 'b']);
    act(() => form.current.addLine());
    act(() => form.current.addLine());
    expect(new Set(form.current.lines.map((l) => l.key)).size).toBe(4);
    act(() => form.current.setLine(form.current.lines[2].key, { label: ' c ' }));
    act(() => form.current.moveLine(form.current.lines[2].key, -1));
    act(() => form.current.removeLine('a'));
    act(() => form.current.submit());
    expect(state.t.patchRow).toHaveBeenCalledWith('trip', { title: 'trip', default_type: 'plain', default_cadence_days: null });
    expect(state.i.softDeleteRow.mock.calls).toEqual([['a']]);
    expect(state.i.patchRow.mock.calls).toEqual([['b', { label: 'b', order: 1, default_cost_cents: null }]]);
    expect(state.i.writeRow.mock.calls.map(([i]) => [(i as ChecklistTemplateItem).template_id, (i as ChecklistTemplateItem).label, (i as ChecklistTemplateItem).order])).toEqual([['trip', 'c', 0]]);
    expect(page.result.current.editor).toBeNull();
  });

  it('a repeating one keeps a whole number of days, and a new one gets its items', async () => {
    const page = await open(server(allKeys));
    act(() => page.result.current.create());
    const { result: form } = renderHook(() => useTemplateEditor(page.result.current.editor!.props));
    expect(form.current.canSave).toBe(false);
    act(() => { form.current.setTitle('Reset'); form.current.setType('repeating'); form.current.setCadence('2.6'); form.current.addLine(); });
    act(() => form.current.setLine('new-0', { label: 'Bins' }));
    act(() => form.current.submit());
    const made = state.t.writeRow.mock.calls[0][0] as ChecklistTemplate;
    expect(made).toMatchObject({ title: 'Reset', default_type: 'repeating', default_cadence_days: 3, created_by: 'me' });
    expect(state.i.writeRow.mock.calls[0][0]).toMatchObject({ template_id: made.id, label: 'Bins' });
  });

  it('asks before it deletes a template with its items', async () => {
    state.templates = [tpl('trip')];
    state.items = [line('a', 'trip', 0)];
    const page = await open(server(allKeys));
    act(() => page.result.current.edit('trip'));
    await act(async () => {
      page.result.current.editor!.props.onDelete!();
      resolveDialog(getDialogs()[0].id, 1);
    });
    expect(state.i.softDeleteRow).toHaveBeenCalledWith('a');
    expect(state.t.softDeleteRow).toHaveBeenCalledWith('trip');
  });
});
