// HOUP-985: Settings > About took about 2 s to open on a phone. It built every
// panel and all 118 newest What's new rows in one frame. Every settings page
// now draws through SettingsPanels (first panel now, the rest a frame later)
// and an open What's new release draws its rows top first (useDrawInSteps).
import * as React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';

const { Text } = await import('@homeup/ui');
const { SettingsPanels } = await import('../features/settings/settings-panels');
const { WhatsNewGroups, WhatsNewRow } = await import('../components/whats-new/whats-new-list');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function panel(name: string) {
  return function Panel() {
    return <Text>{name}</Text>;
  };
}

describe('settings pages draw their top first', () => {
  it('SettingsPanels draws the first panel at once and the rest one frame later', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const view = render(<SettingsPanels panels={[panel('one'), panel('two'), panel('three')]} />);
    expect(view.container.textContent).toBe('one');
    act(() => void vi.advanceTimersToNextFrame());
    expect(view.container.textContent).toBe('onetwothree');
  });

  it('no settings screen maps its panels by hand', () => {
    const src = path.resolve(__dirname, '..');
    const files = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : /\.tsx$/.test(d.name) ? [path.join(dir, d.name)] : []));
    // A map whose callback draws its own item as a component: `.map((Panel, i) => <Panel ...`.
    const byHand = /\.map\(\(?\s*([A-Z]\w*)[^=]*=>\s*\(?\s*<\1\b/;
    const offenders = [...files(path.join(src, 'features/settings')), ...files(path.join(src, 'app/settings'))]
      .filter((f) => !f.endsWith('settings-panels.tsx'))
      .filter((f) => byHand.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(src, f));
    expect(offenders, 'Draw settings panels through SettingsPanels').toEqual([]);
    expect(byHand.test('panels.map((Panel, i) => <Panel key={i} />)')).toBe(true);
    expect(byHand.test('list.map(P => (\n <P />))')).toBe(true);
  });

  it("an open What's new release in the history shows 5 rows and Show more, then the rest frame by frame", () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const entries = Array.from({ length: 118 }, (_, i) => ({
      id: `e${i}`,
      date: '2026-12-20',
      title: `Change ${i}`,
      body: 'Body.',
      module: 'app',
      kind: 'improvement',
    }));
    const view = { groups: [{ version: null, date: '2026-12-20', entries }], fixes: [], moreCount: 0, showVersions: true, total: 118 };
    const r = render(<WhatsNewGroups view={view as never} collapsible />);
    const rows = () => (r.container.textContent?.match(/Change \d+/g) ?? []).length;
    expect(rows()).toBe(5);
    const more = r.getByText('Show 113 more changes');
    act(() => void fireEvent.click(more));
    expect(rows()).toBeLessThan(118);
    for (let i = 0; i < 20; i++) act(() => void vi.advanceTimersToNextFrame());
    expect(rows()).toBe(118);
    expect(r.queryByText(/^Show \d+ more/)).toBeNull();
    // 118 rows and 117 dividers in one host; rows wrapped in a fragment child would get none.
    const widest = Math.max(...[...r.container.querySelectorAll('div')].map((d) => d.children.length));
    expect(widest).toBeGreaterThanOrEqual(118 + 117);
  });

  it('each step builds only its new rows (rows are memo), so stepping costs no more than one go', () => {
    expect((WhatsNewRow as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
  });
});
