// Where a reminder to-do came from: the one list of template_key prefixes, the
// module each belongs to, the screen it opens and what a row calls it. Read
// from the module manifests (`reminders`), so Tasks, Home, the widget and the
// pushes agree. The edge functions keep a twin of it (_shared/module-rules.ts).

import { ALL_MANIFESTS, MODULE_MANIFESTS } from './module-manifests';
import type { ManifestReminder } from './module-manifest';
import type { ModuleId } from './modules';

type WithReminders = Extract<(typeof MODULE_MANIFESTS)[number], { reminders: readonly ManifestReminder[] }>;

export type ReminderOriginKind = WithReminders['reminders'][number]['kind'];

/** Modules whose reminders show on their own, without Tasks: the ones with a screen for them. */
export type ReminderOwner = Extract<WithReminders, { reminders: readonly { href: string }[] }>['id'];

/** Which owners' reminders show, one flag per owner. */
export type ReminderVisibility = Record<ReminderOwner, boolean>;

export interface ReminderSource extends ManifestReminder {
  kind: ReminderOriginKind;
  /** The module that wrote it. */
  module: ModuleId;
  /** That module's name, for "from Costs". */
  label: string;
}

export const REMINDER_SOURCES: readonly ReminderSource[] = ALL_MANIFESTS.flatMap((m) =>
  (m.reminders ?? []).map((r) => ({ ...r, kind: r.kind as ReminderOriginKind, module: m.id as ModuleId, label: m.label })),
);

const BY_PREFIX = new Map(REMINDER_SOURCES.map((s) => [s.prefix, s]));
const BY_KIND = new Map(REMINDER_SOURCES.map((s) => [s.kind, s]));

export function reminderSourceOf(kind: ReminderOriginKind): ReminderSource {
  return BY_KIND.get(kind) as ReminderSource;
}

export function reminderSourceByPrefix(prefix: string): ReminderSource | undefined {
  return BY_PREFIX.get(prefix);
}

/** The modules that own reminders, in registry order. */
export const REMINDER_OWNERS: readonly ReminderOwner[] = [
  ...new Set(REMINDER_SOURCES.filter((s) => s.href).map((s) => s.module as ReminderOwner)),
];

/** The screen and section of an owner's reminders. */
export function reminderOwnerSource(owner: ReminderOwner): ReminderSource {
  return REMINDER_SOURCES.find((s) => s.module === owner && s.href) as ReminderSource;
}

const VISIBILITY = new Map<string, ReminderVisibility>();

/** One flag per owner. The same answers give the same object, so a screen can keep it in a dependency list. */
export function reminderVisibility(shows: (owner: ReminderOwner) => boolean): ReminderVisibility {
  const flags = REMINDER_OWNERS.map((o) => [o, shows(o)] as const);
  const key = flags.map(([, on]) => (on ? '1' : '0')).join('');
  let made = VISIBILITY.get(key);
  if (!made) VISIBILITY.set(key, (made = Object.freeze(Object.fromEntries(flags)) as ReminderVisibility));
  return made;
}
