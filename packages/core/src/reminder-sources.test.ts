import { describe, expect, it } from 'vitest';
import { buildHeroItems, homeFeedGates } from './hero';
import { ALL_MODULE_IDS } from './modules';
import { REMINDER_OWNERS, REMINDER_SOURCES } from './reminder-sources';
import { reminderKey } from './reminders';
import { isStoreSynced } from './store-modules';
import { isMovingListTask, reminderOwnerSection, taskOpenHref, taskOwnerModule, taskReminderOrigin } from './task-modules';
import { buildWidgetSnapshotItems, readWidgetModuleFlags, widgetHeroVisibility, widgetModuleFlags } from './widget-snapshot';
import type { HouseholdTask } from './types';
// The notify-* edge functions' twin of the owners and screens.
import * as twin from '../../../supabase/functions/_shared/module-rules';

const TODAY = '2026-12-23';
const allOn = new Set<string>(ALL_MODULE_IDS);
const allOnBut = (...off: string[]) => new Set<string>(ALL_MODULE_IDS.filter((m) => !off.includes(m)));

const task = (over: Partial<HouseholdTask>) =>
  ({ id: 't', group_id: 'g', title: 't', due_date: TODAY, due_time: null, done: false, deleted: false, private: false, assigned_to: null, template_key: null, offset_days: null, ...over }) as HouseholdTask;

const REMINDERS = REMINDER_SOURCES.map((s) => task({ id: s.kind, template_key: reminderKey(s.kind, 'origin-1', 'x') }));

describe('where a reminder came from', () => {
  it('declares each prefix and kind once', () => {
    expect(new Set(REMINDER_SOURCES.map((s) => s.prefix)).size).toBe(REMINDER_SOURCES.length);
    expect(new Set(REMINDER_SOURCES.map((s) => s.kind)).size).toBe(REMINDER_SOURCES.length);
  });

  it('gives every reminder with a screen a name, that screen and synced to-dos', () => {
    for (const s of REMINDER_SOURCES.filter((r) => r.href)) {
      const origin = taskReminderOrigin({ template_key: reminderKey(s.kind, 'o1', 'x') }, allOn);
      expect(origin?.label, s.prefix).toBeTruthy();
      expect(origin?.href.startsWith(s.href as string), s.prefix).toBe(true);
      expect(isStoreSynced('household_tasks', new Set([s.module])), `${s.module} alone syncs household_tasks`).toBe(true);
    }
  });

  it("reads the item's id from a key with more than one part after it", () => {
    const visit = { id: 'v', template_key: 'health-reminder:c1:visit:2027-01-12' } as HouseholdTask;
    expect(taskOpenHref(visit, allOnBut('household'))).toBe('/health?open=c1');
    expect(twin.taskOpenHref(visit, allOnBut('household'))).toBe('/health?open=c1');
  });

  it('keeps the edge functions on the same owners and screens', () => {
    for (const t of REMINDERS) {
      expect(twin.taskOwnerModule(t), t.id).toBe(taskOwnerModule(t));
      expect(twin.taskOpenHref(t, allOnBut('household')), t.id).toBe(taskOpenHref(t, allOnBut('household')));
    }
  });

  it('names an insurance renewal as Insurance and opens its policy, never Moving', () => {
    const renewal = task({ template_key: 'insurance-renewal:p1:2027-03-06' });
    const [item] = buildHeroItems({ tasks: [renewal], appointments: [], apartments: [], today: TODAY, householdVisible: true, searchVisible: false });
    expect(item).toMatchObject({ type: 'reminder', sourceLabel: 'Insurance' });
    expect(isMovingListTask(renewal)).toBe(false);
    expect(taskReminderOrigin(renewal, allOn)).toEqual({ label: 'Insurance', href: '/insurance?policy=p1' });
    expect(taskReminderOrigin(renewal, allOnBut('insurance'))).toBeNull();
  });

  it('says Moving only for a to-do from the moving list', () => {
    expect(isMovingListTask(task({ template_key: 'move-book-removalist', offset_days: -30 }))).toBe(true);
    expect(isMovingListTask(task({ template_key: 'something-new:a:b' }))).toBe(false);
  });
});

describe('Home and the widget show the same reminders', () => {
  const home = (enabled: ReadonlySet<string>, hidden: string[]) => {
    const gates = homeFeedGates([...hidden, ...ALL_MODULE_IDS.filter((m) => !enabled.has(m))], { feature: () => enabled.has('household'), isEnabled: (id) => enabled.has(id) });
    return buildHeroItems({ tasks: REMINDERS, appointments: [], apartments: [], today: TODAY, householdVisible: gates.tasks, searchVisible: false, reminderOwnersVisible: gates.reminders }).map((i) => i.id);
  };
  const widget = (enabled: ReadonlySet<string>, hidden: string[]) => {
    // Through the snapshot, as the widget reads it back.
    const flags = readWidgetModuleFlags(JSON.parse(JSON.stringify(widgetModuleFlags(enabled, hidden))));
    return buildWidgetSnapshotItems(
      buildHeroItems({ tasks: REMINDERS, appointments: [], apartments: [], today: TODAY, searchVisible: false, ...widgetHeroVisibility(flags) }),
      null,
    ).map((i) => i.id);
  };

  it.each(ALL_MODULE_IDS)('with %s off', (off) => {
    for (const enabled of [allOnBut(off), allOnBut('household', off)]) {
      expect(widget(enabled, []).sort()).toEqual(home(enabled, []).sort());
      if ((REMINDER_OWNERS as readonly string[]).includes(off)) {
        expect(widget(enabled, [])).not.toContain(REMINDER_SOURCES.find((s) => s.module === off && s.href)?.kind);
      }
    }
  });

  it.each(REMINDER_OWNERS)('with the section of %s hidden by the person', (owner) => {
    const hidden = [reminderOwnerSection(owner)];
    expect(widget(allOn, hidden).sort()).toEqual(home(allOn, hidden).sort());
  });
});
