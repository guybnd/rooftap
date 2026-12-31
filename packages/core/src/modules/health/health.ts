// Health module: checkups that come round, like a dentist visit every six
// months.
//
// The pure part of the module: its row type and the view helpers both apps'
// screens and the Assistant's tools use. Grouping, labels, the Hero and each
// row's menu live here, never in a screen, so web and the phone can't drift.
// Dates follow core repeats.ts, as Home care's do. Hooks that read and write
// the store are in use-health.ts.
//
// Health advises nothing: how often a check comes round is the person's to
// say, and every kind starts at once a year.
import { addDaysISO, daysBetweenISO, formatTime12h } from '../../date-utils';
import { firstName, type MemberProfiles } from '../../household-people';
import { formatDate } from '../../locale';
import { isoDayParts, REPEAT_LOG_MAX, REPEAT_SOON_DAYS, repeatDone, repeatEveryLabel, repeatWear, type IntervalUnit, type Wear } from '../../repeats';
import type { RowMenu } from '../../row-actions';
import type { SectionHue } from '../../section-hues';
import { compareStrings } from '../../sort';

export type HealthKind = 'checkup' | 'dentist' | 'eyes' | 'blood' | 'other';
export type HealthState = 'active' | 'paused';

export interface HealthLogEntry {
  /** Day it was done, YYYY-MM-DD. */
  on: string;
  by: string | null;
  /** What the finish changed, so reopening the to-do can put it back. */
  prev_due: string | null;
  prev_done?: string | null;
  prev_booked_on?: string | null;
  prev_booked_time?: string | null;
  /** The reminder that was ticked, when it was finished from a to-do. */
  task_id?: string | null;
}

export interface HealthCheck {
  id: string;
  group_id: string;
  title: string;
  /** One of HEALTH_KINDS. A kind a newer app added reads as 'other' (healthKind). */
  kind: string;
  /** Who it is for when they have no account ("Leo"). Null: the person who added it. */
  person_name: string | null;
  state: HealthState;
  every_n: number;
  every_unit: IntervalUnit;
  next_due: string | null;
  last_done: string | null;
  /** The visit, once it is booked. The time is HH:MM or null. */
  booked_on: string | null;
  booked_time: string | null;
  remind: boolean;
  remind_days_before: number;
  done_log: HealthLogEntry[];
  notes: string | null;
  /** "Just me": only created_by and the people in shared_with see it (row-level security too). */
  private: boolean;
  shared_with: string[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

/** The kinds, each with its picture and colour. */
export const HEALTH_KINDS: readonly { id: HealthKind; label: string; hue: SectionHue }[] = [
  { id: 'checkup', label: 'Yearly checkup', hue: 'rose' },
  { id: 'dentist', label: 'Dentist', hue: 'teal' },
  { id: 'eyes', label: 'Eye test', hue: 'orchid' },
  { id: 'blood', label: 'Blood work', hue: 'sun' },
  { id: 'other', label: 'Something else', hue: 'mint' },
];

export function healthKind(kind: string): (typeof HEALTH_KINDS)[number] {
  return HEALTH_KINDS.find((k) => k.id === kind) ?? HEALTH_KINDS[HEALTH_KINDS.length - 1];
}

/** The check's row: its bar's height, and the face at its end (the picked mock's). */
export const HEALTH_ROW = { barPx: 9, facePx: 28 } as const;

/** Who is looking, and how the household's members are called. */
export interface HealthViewer {
  me: string | null | undefined;
  profiles: MemberProfiles;
}

// ── Who it is for, and who sees it ──────────────────────────────────────────

const personName = (check: Pick<HealthCheck, 'person_name'>) => check.person_name?.trim() || null;

/** One key per person: a member's id, or a name with no account. */
export function healthPersonKey(check: Pick<HealthCheck, 'person_name' | 'created_by'>): string {
  const name = personName(check);
  return name ? `name:${name.toLowerCase()}` : (check.created_by ?? '');
}

/** "You", "Ava", "Leo". */
export function healthPersonLabel(check: Pick<HealthCheck, 'person_name' | 'created_by'>, { me, profiles }: HealthViewer): string {
  const name = personName(check);
  if (name) return name;
  if (!check.created_by) return 'Former member';
  if (check.created_by === me) return 'You';
  const p = profiles[check.created_by];
  return p ? firstName(p.name, p.email) : 'Former member';
}

/** The profiles, with an entry for each person who has no account, so the app's own Avatar draws them too. */
export function healthFaces(checks: readonly HealthCheck[], profiles: MemberProfiles): MemberProfiles {
  const out = { ...profiles };
  for (const c of checks) {
    const name = personName(c);
    if (name) out[healthPersonKey(c)] = { name, email: '', avatar: null };
  }
  return out;
}

/** The people the checks are for: you, then the others by name. */
export function healthPeople(checks: readonly HealthCheck[], viewer: HealthViewer): { key: string; label: string }[] {
  const people = new Map<string, string>();
  for (const c of checks) people.set(healthPersonKey(c), healthPersonLabel(c, viewer));
  return [...people]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => Number(b.key === viewer.me) - Number(a.key === viewer.me) || compareStrings(a.label, b.label));
}

/** Names already used for people with no account, to pick again. */
export function healthNames(checks: readonly HealthCheck[]): string[] {
  const names = new Map<string, string>();
  for (const c of checks) {
    const name = personName(c);
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].sort(compareStrings);
}

/** Only the person who added a check says who sees it, and deletes it while it is private. */
export function ownsHealthCheck(check: Pick<HealthCheck, 'created_by'>, me: string | null | undefined): boolean {
  return !!me && check.created_by === me;
}

const memberName = (id: string, profiles: MemberProfiles) => firstName(profiles[id]?.name, profiles[id]?.email);
const joined = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** "Shared with Ava", "Shared with you", or null when it is not shared by name. */
export function healthSharedLabel(check: HealthCheck, { me, profiles }: HealthViewer): string | null {
  if (!check.private || !check.shared_with?.length) return null;
  if (!ownsHealthCheck(check, me)) return 'Shared with you';
  const names = check.shared_with.filter((id) => profiles[id]).map((id) => memberName(id, profiles));
  return names.length ? `Shared with ${joined(names)}` : null;
}

// ── Dates ───────────────────────────────────────────────────────────────────

const dateOf = (iso: string) => {
  const [y, m, d] = isoDayParts(iso);
  return new Date(y, m - 1, d);
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const lowerFirst = (text: string) => (/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);

/** "12 days late", "Today", "In 3 weeks", "March", "March 2028". */
export function healthDueText(dateISO: string, todayISO: string): string {
  const days = daysBetweenISO(todayISO, dateISO);
  if (days < 0) return -days < 60 ? `${plural(-days, 'day')} late` : `${plural(Math.floor(-days / 30), 'month')} late`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 14) return `In ${days} days`;
  if (days < 56) return `In ${Math.round(days / 7)} weeks`;
  // From eleven months on, a bare month could be this one.
  return formatDate(dateOf(dateISO), days < 335 ? { month: 'long' } : { month: 'long', year: 'numeric' });
}

/** "14 June", with its year when it is not within the next eleven months. */
function dayText(dateISO: string, todayISO: string): string {
  const days = daysBetweenISO(todayISO, dateISO);
  return formatDate(dateOf(dateISO), days >= 0 && days < 335 ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}

/** How long before it is due a check counts as "to book": its own notice, and two weeks when it comes round slowly enough. */
const bookWindow = (check: Pick<HealthCheck, 'remind_days_before' | 'every_n' | 'every_unit'>) =>
  Math.max(healthNotice(check, check.remind_days_before), Math.min(REPEAT_SOON_DAYS, noticeMax(check)));

/** Time to book it: due soon or late, with no visit booked. */
export function healthToBook(check: HealthCheck, todayISO: string): boolean {
  return check.state === 'active' && !check.booked_on && !!check.next_due && check.next_due <= addDaysISO(todayISO, bookWindow(check));
}

/** The day that matters next: the visit when it is booked, else the due date. */
const nextDay = (c: HealthCheck) => c.booked_on ?? c.next_due;

function byDay(a: HealthCheck, b: HealthCheck): number {
  return compareStrings(nextDay(a) ?? '9999', nextDay(b) ?? '9999') || compareStrings(a.title, b.title) || compareStrings(a.id, b.id);
}

export type HealthGroupId = 'now' | 'booked' | 'later' | 'paused';

export interface HealthGroup {
  id: HealthGroupId;
  label: string;
  checks: HealthCheck[];
}

/** The list: what to book first, then the visits booked, then the rest. Empty groups are left out. */
export function healthGroups(checks: readonly HealthCheck[], todayISO: string): HealthGroup[] {
  const sorted = [...checks].sort(byDay);
  const active = sorted.filter((c) => c.state === 'active');
  const groups: HealthGroup[] = [
    { id: 'now', label: 'Book now', checks: active.filter((c) => healthToBook(c, todayISO)) },
    { id: 'booked', label: 'Booked', checks: active.filter((c) => !!c.booked_on) },
    { id: 'later', label: 'Later', checks: active.filter((c) => !c.booked_on && !healthToBook(c, todayISO)) },
    { id: 'paused', label: 'Paused', checks: sorted.filter((c) => c.state === 'paused') },
  ];
  return groups.filter((g) => g.checks.length > 0);
}

/** The Hero (Hearth H1): how many to book, and what comes next. */
export function healthLede(checks: readonly HealthCheck[], todayISO: string, viewer: HealthViewer): { value: number; label: string; caption: string } {
  const value = checks.filter((c) => healthToBook(c, todayISO)).length;
  const next = checks
    .filter((c) => c.state === 'active' && (nextDay(c) ?? '') >= todayISO)
    .sort(byDay)[0];
  const who = next && healthPersonKey(next) !== viewer.me ? ` for ${healthPersonLabel(next, viewer)}` : '';
  return {
    value,
    label: value === 1 ? 'check to book' : 'checks to book',
    caption: next ? `Next: ${lowerFirst(next.title)}${who}, ${dueInLine(nextDay(next)!, todayISO)}` : 'Nothing coming up',
  };
}

/** A due text in the middle of a line: "in 3 weeks", but still "March". */
function dueInLine(dateISO: string, todayISO: string): string {
  const text = healthDueText(dateISO, todayISO);
  return /^(In \d|Today|Tomorrow)/.test(text) ? lowerFirst(text) : text;
}

/** "Booked 12 January, 9:30 AM". */
function bookedText(check: Pick<HealthCheck, 'booked_on' | 'booked_time'>, todayISO: string): string {
  return `Booked ${dayText(check.booked_on!, todayISO)}${check.booked_time ? `, ${formatTime12h(check.booked_time)}` : ''}`;
}

export interface HealthRowView {
  /** The first words of the line, and whether they ask for something. */
  when: string;
  late: boolean;
  /** The rest of the line, or null. */
  rest: string | null;
  /** Words before the date: "Shared with Ava". */
  before: string | null;
}

/** The row's second line: "12 days late · every year", "Shared with Ava · in 3 weeks". */
export function healthRowView(check: HealthCheck, todayISO: string, viewer: HealthViewer): HealthRowView {
  const before = healthSharedLabel(check, viewer);
  const day = check.next_due;
  if (check.state === 'paused') return { before, when: repeatEveryLabel(check), late: false, rest: null };
  if (check.booked_on) {
    const past = check.booked_on < todayISO;
    return { before, when: bookedText(check, todayISO), late: past, rest: past ? 'done?' : null };
  }
  if (!day) return { before, when: 'No date yet', late: false, rest: before ? null : repeatEveryLabel(check) };
  return { before, when: before ? dueInLine(day, todayISO) : healthDueText(day, todayISO), late: day < todayISO, rest: before ? null : repeatEveryLabel(check) };
}

/** How far a check is through its interval; a paused one shows no bar. */
export const healthWear = (check: HealthCheck, todayISO: string): Wear | null => (check.state === 'active' ? repeatWear(check, todayISO) : null);

// ── The sheet ───────────────────────────────────────────────────────────────

const HEALTH_REMIND_OPTIONS: readonly { days: number; label: string }[] = [
  { days: 7, label: '1 week before' },
  { days: 14, label: '2 weeks before' },
  { days: 21, label: '3 weeks before' },
  { days: 42, label: '6 weeks before' },
];

const UNIT_DAYS = { day: 1, week: 7, month: 30, year: 365 } as const;
/** Half the interval: with more notice than that, a check that was just done asks to be booked again. */
const noticeMax = (every: Pick<HealthCheck, 'every_n' | 'every_unit'>) => Math.floor((every.every_n * UNIT_DAYS[every.every_unit]) / 2);

/** The notice a check can have: the one asked for, or the longest choice that fits how often it comes round. */
export function healthNotice(every: Pick<HealthCheck, 'every_n' | 'every_unit'>, days: number): number {
  const max = noticeMax(every);
  return days <= max ? days : (HEALTH_REMIND_OPTIONS.findLast((o) => o.days <= max)?.days ?? max);
}

/** The choices of notice for how often it comes round, with the one it has when that is not a usual one. */
export function healthRemindOptions(every: Pick<HealthCheck, 'every_n' | 'every_unit'>, days: number): readonly { days: number; label: string }[] {
  const now = healthNotice(every, days);
  const fits = HEALTH_REMIND_OPTIONS.filter((o) => o.days <= noticeMax(every));
  if (fits.some((o) => o.days === now)) return fits;
  return [...fits, { days: now, label: now ? healthRemindText(now) : 'On the day' }].sort((a, b) => a.days - b.days);
}

/** "3 weeks before", "10 days before", "on the day". */
export function healthRemindText(days: number): string {
  if (days <= 0) return 'on the day';
  return days % 7 === 0 ? `${plural(days / 7, 'week')} before` : `${plural(days, 'day')} before`;
}

export interface HealthSheetView {
  /** "You · every year". */
  sub: string;
  due: { title: string; sub: string };
  remind: string;
  book: string;
}

/** What one check's sheet says. */
export function healthSheetView(check: HealthCheck, todayISO: string, viewer: HealthViewer): HealthSheetView {
  const shared = healthSharedLabel(check, viewer);
  const due = check.next_due ? `Due ${dayText(check.next_due, todayISO)}` : 'No date yet';
  const last = check.last_done ? `Last done ${formatDate(dateOf(check.last_done), { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Not done yet';
  const mine = !check.private || ownsHealthCheck(check, viewer.me);
  return {
    sub: [healthPersonLabel(check, viewer), repeatEveryLabel(check), check.state === 'paused' ? 'paused' : null, shared ? lowerFirst(shared) : null].filter(Boolean).join(' · '),
    due: check.booked_on ? { title: bookedText(check, todayISO), sub: due } : { title: due, sub: last },
    remind: `Remind ${!check.private ? 'us' : mine ? 'me' : healthPersonLabel(check, viewer)} ${healthRemindText(check.remind_days_before)}`,
    book: check.booked_on ? 'Change visit' : 'Book',
  };
}

/** Who sees the check's files, from the files themselves: a check that is shared does not share them. */
export function healthFilesSeen(files: readonly { private?: boolean | null }[], check: Pick<HealthCheck, 'private'>): string {
  const own = files.filter((f) => f.private).length;
  if (files.length === 0) return check.private ? 'Only you' : 'Everyone at home';
  if (own === files.length) return 'Only you';
  return own === 0 ? 'Everyone at home' : `${own} only you`;
}

// ── Changing it ─────────────────────────────────────────────────────────────

/**
 * The patch for a check done on `doneISO`: logged, the booking cleared and the
 * next date worked out (core repeatDone). The database does the same for a
 * ticked visit (household_tasks_health_done).
 */
export function healthDonePatch(check: HealthCheck, doneISO: string, by: string | null): Pick<HealthCheck, 'last_done' | 'next_due' | 'done_log' | 'booked_on' | 'booked_time'> {
  const entry: HealthLogEntry = {
    on: doneISO,
    by,
    prev_due: check.next_due,
    prev_done: check.last_done,
    prev_booked_on: check.booked_on,
    prev_booked_time: check.booked_time,
  };
  return { ...repeatDone(check, doneISO), booked_on: null, booked_time: null, done_log: [...(check.done_log ?? []), entry].slice(-REPEAT_LOG_MAX) };
}

/** "Done. Next: June 2027". */
export function healthDoneMessage(nextDueISO: string | null, todayISO: string): string {
  return nextDueISO ? `Done. Next: ${dueInLine(nextDueISO, todayISO)}` : 'Done';
}

export interface HealthRowHandlers {
  onOpen?: () => void;
  onDone?: () => void;
  onEdit?: () => void;
  /** Shares it with a member, or stops. */
  onShare?: (userId: string, on: boolean) => void;
  onState?: (state: HealthState) => void;
  onDelete?: () => void;
}

/**
 * The check's menu (Hearth §13.7), on its row and behind the sheet's dots.
 * `members` are the household's user ids. Sharing and deleting show only to
 * the person who may do them.
 */
export function healthRowMenu(check: HealthCheck, h: HealthRowHandlers, { me, profiles }: HealthViewer, members: readonly string[]): RowMenu {
  const owner = ownsHealthCheck(check, me);
  const others = owner && check.private ? members.filter((id) => id !== me && profiles[id]) : [];
  const shared = check.shared_with ?? [];
  return {
    title: check.title,
    kind: 'Check',
    actions: [
      h.onOpen && { id: 'open', label: 'Open', group: 'open', icon: 'open', run: h.onOpen },
      h.onDone && check.state === 'active' && { id: 'done', label: 'Done today', group: 'state', icon: 'done', run: h.onDone },
      h.onShare &&
        others.length > 0 && {
          id: 'share',
          label: 'Share with',
          group: 'share',
          icon: 'share',
          value: shared.length ? joined(shared.filter((id) => profiles[id]).map((id) => memberName(id, profiles))) : undefined,
          options: others.map((id) => ({ id, label: memberName(id, profiles), checked: shared.includes(id), run: () => h.onShare!(id, !shared.includes(id)) })),
        },
      h.onEdit && { id: 'edit', label: 'Edit', group: 'edit', icon: 'edit', run: h.onEdit },
      h.onState && {
        id: 'pause',
        label: check.state === 'paused' ? 'Start again' : 'Pause',
        group: 'edit',
        icon: check.state === 'paused' ? 'undo' : 'snooze',
        run: () => h.onState!(check.state === 'paused' ? 'active' : 'paused'),
      },
      h.onDelete && (owner || !check.private) && { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', run: h.onDelete },
    ],
  };
}
