// @vitest-environment jsdom
// HOUP-1111: the templates page's list and editor (core
// useChecklistTemplates), once for the phone and the web page.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDialogs, resolveDialog } from '../../dialog-store';
import type { ChecklistTemplate, ChecklistTemplateItem } from '../../types';

const state = vi.hoisted(() => ({
  templates: [] as unknown[],
  items: [] as unknown[],
  t: { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() },
  i: { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() },
}));
vi.mock('../../data/stores', () => ({ checklistTemplates$: () => 'templates', checklistTemplateItems$: () => 'items' }));
vi.mock('../../data/create-group-store', () => ({ useReconnectSync: () => {}, useStoreHelpers: (s: string) => (s === 'templates' ? state.t : state.i) }));
vi.mock('../../data/use-rows', () => ({ useRows: (s: string) => (s === 'templates' ? state.templates : state.items) }));
// The starters have their own test (starter-templates.test.ts).
vi.mock('./starter-templates', () => ({ useStarterTemplates: () => {} }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: () => true }) }));

const { useChecklistTemplates, useTemplateEditor } = await import('./use-checklist-templates');

const tpl = (id: string, over: Partial<ChecklistTemplate> = {}) =>
  ({ id, group_id: 'g', title: id, default_type: 'plain', default_cadence_days: null, template_key: null, created_at: '2026-01-01', deleted: false, ...over }) as ChecklistTemplate;
const line = (id: string, template_id: string, order: number) =>
  ({ id, template_id, group_id: 'g', label: id, order, default_cost_cents: null, deleted: false }) as ChecklistTemplateItem;

const open = async () => {
  const r = renderHook(() => useChecklistTemplates('g', 'me'));
  await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  return r;
};

beforeEach(() => {
  vi.clearAllMocks();
  state.templates = [];
  state.items = [];
});

describe('the editor', () => {
  it('saves an edit: removed items go, kept ones move, new ones are added, blank ones are dropped', async () => {
    state.templates = [tpl('trip')];
    state.items = [line('b', 'trip', 1), line('a', 'trip', 0)];
    const page = await open();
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
    const page = await open();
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
    const page = await open();
    act(() => page.result.current.edit('trip'));
    await act(async () => {
      page.result.current.editor!.props.onDelete!();
      resolveDialog(getDialogs()[0].id, 1);
    });
    expect(state.i.softDeleteRow).toHaveBeenCalledWith('a');
    expect(state.t.softDeleteRow).toHaveBeenCalledWith('trip');
  });
});
