'use client';

// The Care view of Home Setup, for both apps: which jobs it lists and how,
// its two sheets, and the message after a job is done. The screens draw it.

import { useMemo, useState } from 'react';
import { todayISO } from '../../date-utils';
import { useLocalPref } from '../../data/use-local-pref';
import { feel } from '../../feel';
import type { MemberProfiles } from '../../household-people';
import { personFirstName } from '../../item-sheet';
import { undoToast } from '../../undo-toast';
import { careKpis, careYearStrip } from './care-dashboard';
import type { CareMode } from './care-parts';
import { careDateLabel, careDueGroups, careOverview, careRoomGroups, careRoomOptions, careSeasonGroups, nextDueAfter, type CareJob } from './home-care';
import { useCareJobs, type CareJobEdit } from './use-care-jobs';
import { useCarePicker } from './use-care-picker';

const careMode = (raw: string | null): CareMode => (raw === 'seasons' || raw === 'rooms' ? raw : 'due');

/** "Add 3 jobs", the label under a list of ticks. */
export function addJobsLabel(count: number): string {
  return count > 0 ? `Add ${count} ${count === 1 ? 'job' : 'jobs'}` : 'Add jobs';
}

export function useCarePage({
  groupId,
  currentUserId,
  region,
  memberProfiles,
  setupRooms,
}: {
  groupId: string | undefined;
  currentUserId: string | null;
  region: string | null | undefined;
  memberProfiles: MemberProfiles;
  setupRooms: string[];
}) {
  const care = useCareJobs(groupId, currentUserId, region);
  const { jobs, loaded, southern } = care;
  const today = todayISO();
  const [mode, setMode] = useLocalPref('care.mode', careMode);

  const [editing, setEditing] = useState<CareJob | null>(null);
  const [adding, setAdding] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [showPaused, setShowPaused] = useState(false);
  const [showHidden, setShowHidden] = useState(false);

  const overview = useMemo(() => careOverview(jobs, today), [jobs, today]);
  const due = useMemo(() => careDueGroups(jobs, today), [jobs, today]);
  const seasons = useMemo(
    () => careSeasonGroups(jobs, today, southern).map((s) => ({ ...s, total: s.current ? s.done + s.jobs.length : 0 })),
    [jobs, today, southern],
  );
  const rooms = useMemo(() => careRoomGroups(jobs, today), [jobs, today]);
  const roomOptions = useMemo(() => careRoomOptions(jobs, setupRooms), [jobs, setupRooms]);
  const paused = useMemo(() => jobs.filter((j) => j.state === 'paused'), [jobs]);
  const hidden = useMemo(() => jobs.filter((j) => j.state === 'hidden'), [jobs]);
  const kpis = useMemo(() => careKpis(jobs, today), [jobs, today]);
  const year = useMemo(() => careYearStrip(jobs, today), [jobs, today]);

  const picker = useCarePicker(jobs, region, true);
  const resume = (job: CareJob) => care.setState(job.id, 'active');

  return {
    care,
    jobs,
    loaded,
    southern,
    today,
    mode,
    setMode,
    overview,
    due,
    /** `total` is this season's jobs, done ones too; 0 for the seasons to come. */
    seasons,
    rooms,
    kpis,
    year,
    nameOf: (id: string | null) => {
      const person = id ? memberProfiles[id] : undefined;
      return personFirstName(person?.name || person?.email || 'Someone');
    },
    /** Nothing on the list yet: the page is the starter picker. */
    firstRun: loaded && jobs.length === 0,
    starter: {
      picker,
      label: addJobsLabel(picker.state.picked.size),
      canAdd: picker.state.picked.size > 0 || picker.state.skipped.size > 0,
      add: () => {
        feel('commit');
        const { picked, hidden: notForUs } = picker.result();
        care.addSuggestions(picked, notForUs);
      },
    },
    open: setEditing,
    add: () => setAdding(true),
    suggest: () => setSuggesting(true),
    suggestions: { open: suggesting, setOpen: setSuggesting },
    finish: (job: CareJob) => {
      feel('success');
      care.markDone(job.id);
      undoToast(`Done. Next: ${careDateLabel(nextDueAfter(job, today), today)}`, () => care.undoDone(job.id), { ms: 5000 });
    },
    /** The jobs that are off the schedule, folded until opened. */
    offLists: [
      { key: 'paused', title: 'Paused', hint: undefined, jobs: paused, open: showPaused, toggle: () => setShowPaused((v) => !v), actionLabel: 'Resume', act: resume },
      {
        key: 'hidden',
        title: 'Hidden',
        hint: "Things your home doesn't have. They stay out of suggestions.",
        jobs: hidden,
        open: showHidden,
        toggle: () => setShowHidden((v) => !v),
        actionLabel: 'Bring back',
        act: resume,
      },
    ].filter((l) => l.jobs.length > 0),
    /** The add and edit sheet's props. */
    jobSheet: {
      open: adding || !!editing,
      onClose: () => {
        setAdding(false);
        setEditing(null);
      },
      job: editing ?? undefined,
      southern,
      rooms: roomOptions,
      onSave: (edit: CareJobEdit) => {
        if (editing) care.saveJob(editing.id, edit);
        else care.addJob(edit);
      },
      onDelete: editing ? () => care.remove(editing.id) : undefined,
    },
  };
}
