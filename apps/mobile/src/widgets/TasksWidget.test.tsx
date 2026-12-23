// The widget is painted from buildWidgetTree's walk of the JSX, which calls
// each component as a plain function. A fragment (no function type) or a
// component returning null throws there, and requestWidgetUpdate swallows the
// error, so the widget silently stays blank. Build the real tree here.
import { describe, expect, it, vi } from 'vitest';
import { THEME_FAMILIES, THEME_MODES, themePreference, type WidgetSummary, type WidgetTaskSnapshotItem } from '@homeup/core';

vi.mock('react-native', () => ({
  Image: { resolveAssetSource: () => ({ uri: '' }) },
  Platform: { OS: 'android' },
  NativeModules: {},
  TurboModuleRegistry: { get: () => null, getEnforcing: () => ({}) },
  AppRegistry: { registerHeadlessTask: () => {} },
}));

// The library's TypeScript source (its published lib/ is not transformed here),
// with TasksWidget's own import of the package pointed at the same source.
vi.mock('react-native-android-widget', async () => ({
  ...(await import('../../../../node_modules/react-native-android-widget/src/widgets/FlexWidget')),
  ...(await import('../../../../node_modules/react-native-android-widget/src/widgets/TextWidget')),
  ...(await import('../../../../node_modules/react-native-android-widget/src/widgets/ListWidget')),
  ...(await import('../../../../node_modules/react-native-android-widget/src/widgets/SvgWidget')),
  ...(await import('../../../../node_modules/react-native-android-widget/src/widgets/OverlapWidget')),
}));

import { buildWidgetTree } from '../../../../node_modules/react-native-android-widget/src/api/build-widget-tree';
import { tasksWidgetRepresentation } from './TasksWidget';
import { POP_WIDGET_HEADING_FONT, budgetChipText, weatherGlyph } from './PopWidget';

const today = new Date().toISOString().slice(0, 10);
const row = (over: Partial<WidgetTaskSnapshotItem>): WidgetTaskSnapshotItem =>
  ({
    id: 'task-1',
    title: 'Take out the bins',
    due_date: today,
    due_time: null,
    done: false,
    sourceUpdatedAt: null,
    type: 'task',
    section: 'household',
    sourceLabel: 'Task',
    toggleable: true,
    openPath: null,
    ...over,
  }) as WidgetTaskSnapshotItem;

const summary: WidgetSummary = {
  openTodoCount: 2,
  toBuyCount: 3,
  doneTodayCount: 0,
  budget: { spentCents: 1000, budgetCents: 2000, tone: 'success', currencySymbol: '$' },
  bills: [],
  weather: { tempC: 18, condition: 'Cloudy', iconKey: 'cloudy', updatedAt: '2026-10-19T00:00:00Z', stale: false },
  tasksOn: true,
  groceriesOn: true,
  costsOn: true,
  documentsOn: true,
  upcomingDays: 90,
} as WidgetSummary;

const cases: [string, Parameters<typeof tasksWidgetRepresentation>[0]][] = [
  ['a full feed', { items: [row({}), row({ id: 'event-1', type: 'event', section: 'calendar', due_time: '19:00', toggleable: false, openPath: '/calendar' })], groceries: [], summary }],
  ['an empty feed with no weather or budget', { items: [], groceries: [], summary: { ...summary, weather: null, budget: null } }],
  ['everything done', { items: [row({ done: true })], groceries: [], summary }],
  ['a long feed', { items: Array.from({ length: 12 }, (_, i) => row({ id: `task-${i}` })), groceries: [], summary }],
  ['an Undo line after a tick from the widget', { items: [row({ done: true })], groceries: [], summary: { ...summary, lastTick: { id: 'task-1', title: 'Take out the bins', done: true, at: new Date().toISOString() } } }],
  ['tasks and groceries off', { items: [], groceries: [], summary: { ...summary, tasksOn: false, groceriesOn: false, costsOn: false, weather: null } }],
];

describe('TasksWidget tree', () => {
  it.each(cases)('builds light and dark trees for %s', (_, props) => {
    const { light, dark } = tasksWidgetRepresentation(props) as { light: React.JSX.Element; dark: React.JSX.Element };
    expect(() => buildWidgetTree(light)).not.toThrow();
    expect(() => buildWidgetTree(dark)).not.toThrow();
  });
});

describe('the picked theme', () => {
  const prefs = THEME_FAMILIES.flatMap((f) => THEME_MODES.map((m) => themePreference(f.id, m)));
  it.each(prefs)('builds both trees under %s', (pref) => {
    const { light, dark } = tasksWidgetRepresentation(cases[0][1], pref) as { light: React.JSX.Element; dark: React.JSX.Element };
    expect(() => buildWidgetTree(light)).not.toThrow();
    expect(() => buildWidgetTree(dark)).not.toThrow();
  });

  it('follows the phone on Auto and pins a mode', () => {
    // The root's ground: the `to` end of its glow gradient.
    const backgroundOf = (el: React.JSX.Element) => JSON.stringify(buildWidgetTree(el)).match(/"to":"(#[0-9a-fA-F]{6})"/)?.[1];
    const system = tasksWidgetRepresentation(cases[0][1], 'ember:auto') as { light: React.JSX.Element; dark: React.JSX.Element };
    expect(backgroundOf(system.light)).toBeDefined();
    expect(backgroundOf(system.light)).not.toBe(backgroundOf(system.dark));
    const pinned = tasksWidgetRepresentation(cases[0][1], 'sorbet:light') as { light: React.JSX.Element; dark: React.JSX.Element };
    expect(backgroundOf(pinned.light)).toBe(backgroundOf(pinned.dark));
    expect(backgroundOf(pinned.light)).not.toBe(backgroundOf(system.light));
  });
});

describe('a task row', () => {
  it('opens the task, and only its tick circle finishes it', () => {
    const json = JSON.stringify(
      buildWidgetTree((tasksWidgetRepresentation({ items: [row({})], groceries: [], summary }) as { light: React.JSX.Element }).light),
    );
    expect(json).toContain('mobile://tasks?focus=task-1');
    expect(json.match(/"clickAction":"TOGGLE_TASK"/g)).toHaveLength(1);
    expect(json).toContain('Finish Take out the bins');
  });
});

describe("the day before's snapshot, drawn after midnight (HOUP-1124)", () => {
  it.each(['ember:auto', 'pop:auto'] as const)('says nothing is on instead of a blank list under %s', (pref) => {
    const items = [row({ done: true, due_date: '2026-01-01', doneOn: '2026-01-01' })];
    const { light } = tasksWidgetRepresentation({ items, groceries: [], summary }, pref) as { light: React.JSX.Element };
    const json = JSON.stringify(buildWidgetTree(light));
    expect(json).toContain('Nothing on the agenda.');
    expect(json).not.toContain('Take out the bins');
  });
});

describe('the Undo line', () => {
  const ticked = (at: string) => ({ ...summary, lastTick: { id: 'task-1', title: 'Take out the bins', done: true, at } });
  const tree = (s: WidgetSummary) =>
    JSON.stringify(buildWidgetTree((tasksWidgetRepresentation({ items: [row({ done: true })], groceries: [], summary: s }) as { light: React.JSX.Element }).light));
  it('names the task a widget tick just finished, with a tap that reverses it', () => {
    const json = tree(ticked(new Date().toISOString()));
    expect(json).toContain('Finished Take out the bins');
    expect(json).toContain('"clickAction":"TOGGLE_TASK"');
  });
  it('is gone once the undo window has passed', () => {
    expect(tree(ticked('2000-01-01T00:00:00.000Z'))).not.toContain('Finished Take out the bins');
  });
});

describe('the Pop widget', () => {
  const trees = (pref: Parameters<typeof tasksWidgetRepresentation>[1]) => {
    const { light, dark } = tasksWidgetRepresentation(cases[0][1], pref) as { light: React.JSX.Element; dark: React.JSX.Element };
    return { light: JSON.stringify(buildWidgetTree(light)), dark: JSON.stringify(buildWidgetTree(dark)) };
  };

  it.each(cases)('builds for %s', (_, props) => {
    const { light, dark } = tasksWidgetRepresentation(props, 'pop:auto') as { light: React.JSX.Element; dark: React.JSX.Element };
    expect(() => buildWidgetTree(light)).not.toThrow();
    expect(() => buildWidgetTree(dark)).not.toThrow();
  });

  it('letters headings in the bundled Archivo Black, day and night', () => {
    const { light, dark } = trees('pop:auto');
    expect(light).toContain(POP_WIDGET_HEADING_FONT);
    expect(dark).toContain(POP_WIDGET_HEADING_FONT);
    // Day: pale mint ground, coral shadow. Night: Vapor purple with the grid.
    expect(light).toContain('#F1FAF7');
    expect(light).toContain('#FF5A6E');
    expect(dark).toContain('#1A0034');
    expect(dark).not.toBe(light);
  });

  it('keeps one tick per task and the add button', () => {
    const json = JSON.stringify(
      buildWidgetTree((tasksWidgetRepresentation({ items: [row({})], groceries: [], summary }, 'pop:light') as { light: React.JSX.Element }).light),
    );
    expect(json.match(/"clickAction":"TOGGLE_TASK"/g)).toHaveLength(1);
    expect(json).toContain('mobile://tasks?add=1');
    expect(json).toContain('mobile://tasks?focus=task-1');
  });

  it('leaves the other themes on the Hearth widget', () => {
    expect(trees('ember:auto').light).not.toContain(POP_WIDGET_HEADING_FONT);
  });

  it('keeps the budget chip short enough for one line', () => {
    const b = (spent: number, total: number) => ({ spentCents: spent * 100, budgetCents: total * 100, tone: 'success' as const, currencySymbol: '$' });
    expect(budgetChipText(b(806, 9000))).toBe('$806 of $9,000');
    expect(budgetChipText(b(3781, 4200))).toBe('$419 left');
    expect(budgetChipText(b(4500, 4200))).toBe('$300 over');
  });

  it('picks a weather icon for each condition', () => {
    expect(weatherGlyph('clear')).toBe('sun');
    expect(weatherGlyph('showers')).toBe('rain');
    expect(weatherGlyph('snow-showers')).toBe('snow');
    expect(weatherGlyph('foggy')).toBe('cloud');
  });
});
