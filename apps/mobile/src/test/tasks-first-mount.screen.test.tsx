// Tasks draws its list once when it opens (HOUP-968). The Tasks helper's
// brief loaded on the screen itself, so its answer, landing just after the
// list drew, redrew the whole page and every row. The brief now loads in the
// helper's row inside More, only while More is open (the same fix as Costs,
// HOUP-967).
import { describe, expect, it, vi } from 'vitest';
import { renderScreen } from './render-screen';

const briefs = vi.hoisted(() => ({ reads: 0 }));

vi.mock('@homeup/core', async (orig) => {
  const core = await orig<typeof import('@homeup/core')>();
  return {
    ...core,
    useHelperBrief: (...args: Parameters<typeof core.useHelperBrief>) => {
      briefs.reads++;
      return core.useHelperBrief(...args);
    },
  };
});

describe('Tasks when it opens', () => {
  it('does not load the helper brief until More opens', async () => {
    const { default: Screen } = await import('../app/(tabs)/tasks/index');
    const r = await renderScreen(Screen, {
      tables: { household_tasks: [{ id: 't1', title: 'Mow the lawn', due_date: '2026-11-10', assigned_to: 'me', assignees: ['me'] }] },
      modules: ['household', 'assistant'],
    });
    expect(r.text()).toContain('Mow the lawn');
    expect(briefs.reads).toBe(0);
    r.unmount();
  });
});
