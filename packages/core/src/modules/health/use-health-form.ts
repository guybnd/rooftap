'use client';

// The add and edit form of a check, for both apps' sheets: what the fields
// hold and what each choice changes. The sheet only draws them.

import { useMemo } from 'react';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { healthChecks$ } from '../../data/stores/health-stores';
import { todayISO } from '../../date-utils';
import { useItemForm } from '../../hooks/use-item-form';
import { firstName } from '../../household-people';
import { nextDueAfter } from '../../repeats';
import type { ChoiceOption } from '../../ui-parts';
import { HEALTH_KINDS, healthKind, healthNotice, healthRemindOptions, ownsHealthCheck, type HealthCheck, type HealthKind, type HealthViewer } from './health';

/** The fields the form saves. */
export type HealthCheckEdit = Pick<
  HealthCheck,
  | 'title'
  | 'kind'
  | 'person_name'
  | 'every_n'
  | 'every_unit'
  | 'next_due'
  | 'last_done'
  | 'remind'
  | 'remind_days_before'
  | 'notes'
  | 'private'
  | 'shared_with'
>;

/** A new check: yours, once a year, due now, for your eyes only. */
export function blankHealthCheck(): HealthCheckEdit {
  return {
    title: '',
    kind: 'checkup',
    person_name: null,
    every_n: 1,
    every_unit: 'year',
    next_due: todayISO(),
    last_done: null,
    remind: true,
    remind_days_before: 21,
    notes: null,
    private: true,
    shared_with: [],
  };
}

export function healthCheckDraft(c: HealthCheck): HealthCheckEdit {
  const { title, kind, person_name, every_n, every_unit, next_due, last_done, remind, remind_days_before, notes, shared_with } = c;
  return { title, kind, person_name, every_n, every_unit, next_due, last_done, remind, remind_days_before, notes, private: c.private, shared_with: shared_with ?? [] };
}

/** The "who sees it" choices: only you, each other member, everyone. */
export const HEALTH_SEEN_ME = 'me';
export const HEALTH_SEEN_HOME = 'home';

const NEW_NAME = '+';

export function useHealthForm({
  open,
  check,
  names,
  members,
  viewer,
  onSave,
  onClose,
}: {
  open: boolean;
  /** null adds one. */
  check: HealthCheck | null;
  /** People with no account the household has checks for. */
  names: readonly string[];
  /** The household's user ids. */
  members: readonly string[];
  viewer: HealthViewer;
  onSave: (edit: HealthCheckEdit) => void;
  onClose: () => void;
}) {
  const { form, start, set, tried, refuse } = useItemForm(open, () => ({
    ...(check ? healthCheckDraft(check) : blankHealthCheck()),
    /** The name is being typed. */
    naming: false,
    /** The person chose who sees it, or the next date, so another choice leaves it alone. */
    seenPicked: !!check,
    duePicked: !!check,
  }));
  const { me, profiles } = viewer;
  const mine = !check || ownsHealthCheck(check, me);
  const others = useMemo(() => members.filter((id) => id !== me && profiles[id]), [members, me, profiles]);

  const whoOptions = useMemo<ChoiceOption<string>[]>(() => {
    const own = mine ? 'Me' : (check?.created_by && profiles[check.created_by] ? firstName(profiles[check.created_by].name, profiles[check.created_by].email) : 'Former member');
    return [{ value: '', label: own }, ...names.map((n) => ({ value: n, label: n })), { value: NEW_NAME, label: 'Someone else' }];
  }, [mine, check, names, profiles]);
  const known = form.person_name ? names.find((n) => n.toLowerCase() === form.person_name!.trim().toLowerCase()) : undefined;

  /** A child's check is for the parents to see, unless they say otherwise. */
  const setPerson = (person_name: string | null, naming: boolean) => {
    const forOther = naming || !!person_name;
    set({ person_name, naming, ...(form.seenPicked ? {} : { private: !forOther, shared_with: [] }) });
  };

  const seenOptions = useMemo<ChoiceOption<string>[]>(
    () => [
      { value: HEALTH_SEEN_ME, label: 'Just me' },
      ...others.map((id) => ({ value: id, label: firstName(profiles[id].name, profiles[id].email) })),
      { value: HEALTH_SEEN_HOME, label: 'Everyone at home' },
    ],
    [others, profiles],
  );
  const seen = !form.private ? [HEALTH_SEEN_HOME] : form.shared_with.length ? form.shared_with : [HEALTH_SEEN_ME];
  const toggleSeen = (value: string) => {
    if (value === HEALTH_SEEN_ME) return set({ private: true, shared_with: [], seenPicked: true });
    if (value === HEALTH_SEEN_HOME) return set({ private: false, shared_with: [], seenPicked: true });
    const on = form.private && form.shared_with.includes(value);
    set({ private: true, shared_with: on ? form.shared_with.filter((id) => id !== value) : [...(form.private ? form.shared_with : []), value], seenPicked: true });
  };

  const setSchedule = (patch: Partial<Pick<HealthCheckEdit, 'every_n' | 'every_unit' | 'last_done'>>) => {
    const next = { ...form, ...patch };
    set({ ...patch, ...(form.duePicked ? {} : { next_due: next.last_done ? nextDueAfter(next, next.last_done) : todayISO() }) });
  };

  const naming = form.naming || (!!form.person_name && !known);
  const title = form.title.trim() || (form.kind === 'other' ? '' : healthKind(form.kind).label);
  const titleError = tried && !title ? 'Give it a name' : null;
  const nameError = tried && naming && !form.person_name?.trim() ? 'Say who it is for' : null;

  return {
    form,
    set,
    /** The people it is shared with or everyone: only the person who added it says. */
    canShare: mine,
    kinds: HEALTH_KINDS,
    setKind: (kind: HealthKind) => set({ kind }),
    /** What the title field shows before anything is typed. */
    titleHint: form.kind === 'other' ? 'Skin check' : healthKind(form.kind).label,
    titleError,
    whoOptions,
    who: naming ? NEW_NAME : (known ?? ''),
    setWho: (value: string) => (value === NEW_NAME ? setPerson('', true) : setPerson(value || null, false)),
    naming,
    nameError,
    setName: (person_name: string) => set({ person_name, naming: true }),
    /** "Every N": a whole number from 1 to 999, whatever is typed. */
    setEvery: (text: string) => setSchedule({ every_n: Math.max(1, Math.min(999, Number(text.replace(/\D/g, '')) || 1)) }),
    setUnit: (every_unit: HealthCheckEdit['every_unit']) => setSchedule({ every_unit }),
    /** How long before it is due to remind: only what fits how often it comes round. */
    remindOptions: healthRemindOptions(form, form.remind_days_before),
    remindDays: healthNotice(form, form.remind_days_before),
    setLastDone: (last_done: string | null) => setSchedule({ last_done }),
    setNextDue: (next_due: string | null) => set({ next_due, duePicked: true }),
    seenOptions,
    seen,
    toggleSeen,
    submit: () => {
      if (!title || (naming && !form.person_name?.trim())) return refuse();
      const saved = ({ naming: _n, seenPicked: _s, duePicked: _d, ...f }: typeof form): HealthCheckEdit => ({
        ...f,
        title: f.title.trim() || healthKind(f.kind).label,
        person_name: f.person_name?.trim() || null,
        remind_days_before: healthNotice(f, f.remind_days_before),
        notes: f.notes?.trim() || null,
      });
      onSave(check ? mergeEdit(healthCheckDraft(liveRow(healthChecks$, check)), saved(start), saved(form), [['every_n', 'every_unit'], ['private', 'shared_with']]) : saved(form));
      onClose();
    },
  };
}
