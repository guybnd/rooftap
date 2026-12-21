// Tasks and Groceries read their helper's brief only while More is open
// (HOUP-967, as Costs does). The brief opens the helper's stores and sums
// them for its count; read by the screen, its answer redrew the whole page
// right after it first drew. Now the More menu's helper row reads it.
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { moduleHelper } from '@homeup/core';
import { renderScreen } from './render-screen';

const briefs = vi.hoisted(() => ({ helpers: [] as string[] }));

vi.mock('@homeup/core', async (original) => {
  const m = (await original()) as typeof import('@homeup/core');
  return {
    ...m,
    useHelperBrief: (...args: Parameters<typeof m.useHelperBrief>) => {
      if (args[0].helper) briefs.helpers.push(args[0].helper);
      return m.useHelperBrief(...args);
    },
  };
});

describe('A screen with a helper, when it opens', () => {
  it('Tasks reads no helper brief until More opens', async () => {
    const { default: Screen } = await import('../app/(tabs)/tasks/index');
    briefs.helpers = [];
    const r = await renderScreen(Screen, { modules: ['household', 'assistant'] });
    expect(r.errors).toEqual([]);
    expect(briefs.helpers).toEqual([]);
    r.unmount();
  });

  it('Groceries reads no helper brief until More opens', async () => {
    const { default: Screen } = await import('../app/(tabs)/groceries/index');
    briefs.helpers = [];
    const r = await renderScreen(Screen, { modules: ['groceries', 'assistant'] });
    expect(r.errors).toEqual([]);
    expect(briefs.helpers).toEqual([]);
    r.unmount();
  });

  it('Tasks More shows the helper row, and reads the brief then', async () => {
    const { TasksActionSheet } = await import('@/features/tasks/tasks-action-sheet');
    function More() {
      return (
        <TasksActionSheet
          open
          onOpenChange={() => {}}
          onRefresh={() => {}}
          onGenerate={() => {}}
          isGenerating={false}
          movingActive={false}
          settings={null}
          helperModule="household"
        />
      );
    }
    briefs.helpers = [];
    const r = await renderScreen(More, { modules: ['household', 'assistant'] });
    expect(document.body.textContent).toContain(moduleHelper('household')!.label);
    expect(briefs.helpers).toContain('household');
    r.unmount();
  });
});
