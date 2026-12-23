'use client';

// The Home care job sheet's logic, for both apps' sheets: how often a job
// comes round, when a yearly one does, and who does it.

import { useMemo } from 'react';
import type { GroupMember, PickerOption } from '../../types';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { careJobs$ } from '../../data/stores/care-jobs-store';
import { useItemForm } from '../../hooks/use-item-form';
import { memberLabel, type MemberProfiles } from '../../household-people';
import { monthShort, SEASONS, monthBeforeSeason, seasonBeforeMonth, seasonLabel, type CareJob } from './home-care';
import { blankCareJob, careJobDraft } from './care-parts';
import type { CareJobEdit } from './use-care-jobs';

export type CareCadence = 'interval' | 'season';

export const CARE_CADENCE_OPTIONS: { value: CareCadence; label: string }[] = [
  { value: 'interval', label: 'Every…' },
  { value: 'season', label: 'Once a year' },
];

export function useCareJobForm({
  open,
  job,
  southern,
  rooms,
  groupMembers,
  memberProfiles,
  onSave,
  onClose,
}: {
  open: boolean;
  /** Edit this one; omit to add. */
  job?: CareJob;
  /** The household lives south of the equator, so summer starts in December. */
  southern: boolean;
  rooms: readonly string[];
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  onSave: (edit: CareJobEdit) => void;
  onClose: () => void;
}) {
  const { form, start, set } = useItemForm<CareJobEdit>(open, () => (job ? careJobDraft(job) : blankCareJob()));
  const cadence: CareCadence = form.season_month ? 'season' : 'interval';
  const month = form.season_month ?? 1;
  const season = form.season_month ? seasonBeforeMonth(form.season_month, southern) : null;
  const roomOptions = useMemo<PickerOption[]>(() => rooms.map((r) => ({ value: r, primary: r })), [rooms]);
  const whoOptions = useMemo<PickerOption[]>(
    () => [{ value: '', primary: 'Anyone' }, ...groupMembers.map((m) => ({ value: m.user_id, primary: memberLabel(m.user_id, memberProfiles) }))],
    [groupMembers, memberProfiles],
  );
  /** The months a yearly job may fall in: the ones before a season first. */
  const monthOptions = useMemo<PickerOption[]>(
    () => [
      ...SEASONS.map((s) => ({ value: String(monthBeforeSeason(s, southern)), primary: `Before ${seasonLabel(s).toLowerCase()}` })),
      ...Array.from({ length: 12 }, (_, i) => i + 1)
        .filter((m) => !seasonBeforeMonth(m, southern))
        .map((m) => ({ value: String(m), primary: `In ${monthShort(m)}` })),
    ],
    [southern],
  );
  const canSubmit = !!form.title.trim();
  return {
    form,
    set,
    cadence,
    setCadence: (next: CareCadence) =>
      set(next === 'season' ? { season_month: monthBeforeSeason('summer', southern), every_n: 1, every_unit: 'year' } : { season_month: null }),
    /** "Every N": a whole number from 1 to 999, whatever is typed. */
    setEvery: (text: string) => set({ every_n: Math.max(1, Math.min(999, Number(text.replace(/\D/g, '')) || 1)) }),
    month: String(month),
    setMonth: (value: string) => set({ season_month: Number(value) }),
    /** "Nov, before summer starts" for a month that is just before a season. */
    monthHint: season ? `${monthShort(month)}, before ${season} starts` : undefined,
    monthOptions,
    roomOptions,
    whoOptions,
    canSubmit,
    submit: () => {
      if (!canSubmit) return;
      onSave(job ? mergeEdit(careJobDraft(liveRow(careJobs$, job)), start, form, [['every_n', 'every_unit', 'season_month']]) : form);
      onClose();
    },
  };
}
