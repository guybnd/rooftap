'use client';

// Health module: the checks this person can see, with the writes both apps'
// screens make, and the page's own state (who is picked, which check is open).
// Screens call these and render; they hold no data logic.

import { useCallback, useMemo, useState } from 'react';
import { healthChecks$ } from '../../data/stores/health-stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { todayISO } from '../../date-utils';
import { feel } from '../../feel';
import { useToday } from '../../hooks/use-today';
import type { MemberProfiles } from '../../household-people';
import { revertPatch } from '../../pending-actions';
import { visibleTo } from '../../privacy';
import type { GroupMember } from '../../types';
import { undoToast } from '../../undo-toast';
import {
  healthDoneMessage,
  healthDonePatch,
  healthFaces,
  healthGroups,
  healthLede,
  healthNames,
  healthPeople,
  healthPersonKey,
  healthRowMenu,
  type HealthCheck,
  type HealthState,
  type HealthViewer,
} from './health';
import type { HealthCheckEdit } from './use-health-form';

/** `groupId` undefined opens the inert store (the module is off). */
export function useHealth(groupId: string | undefined, currentUserId: string | null | undefined) {
  const store$ = healthChecks$(groupId);
  useReconnectSync(store$);
  const loaded = useStoreLoaded(store$);
  const checks = useRows(store$, visibleTo('health_checks', currentUserId));
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(store$, currentUserId);

  // The stored row, not this render's list: an Undo tap runs in a closure from
  // before the first change was written.
  const byId = useCallback(
    (id: string): HealthCheck | undefined => {
      const check = store$.peek()?.[id];
      return check && !check.deleted ? { ...check, done_log: [...(check.done_log ?? [])] } : undefined;
    },
    [store$],
  );

  /** Writes a change and returns its undo, or null when the check is gone. */
  const change = useCallback(
    (id: string, patch: (check: HealthCheck) => Partial<HealthCheck>): { patch: Partial<HealthCheck>; undo: () => void } | null => {
      const check = byId(id);
      if (!check) return null;
      const next = patch(check);
      const back = revertPatch(check, next);
      patchRow(id, next);
      return { patch: next, undo: () => patchRow(id, back) };
    },
    [byId, patchRow],
  );

  const add = useCallback(
    (edit: HealthCheckEdit): string | null => {
      if (!groupId) return null;
      const id = envRandomUUID();
      writeRow({
        ...edit,
        id,
        group_id: groupId,
        state: 'active',
        booked_on: null,
        booked_time: null,
        done_log: [],
        created_by: currentUserId ?? null,
        created_at: '',
        updated_at: '',
        deleted: false,
      });
      return id;
    },
    [groupId, currentUserId, writeRow],
  );

  const save = useCallback((id: string, edit: HealthCheckEdit) => patchRow(id, edit), [patchRow]);

  /** Logs it as done today: what the message says, and the exact undo. */
  const markDone = useCallback(
    (id: string): { message: string; undo: () => void } | null => {
      const today = todayISO();
      const done = change(id, (c) => healthDonePatch(c, today, currentUserId ?? null));
      return done && { message: healthDoneMessage(done.patch.next_due ?? null, today), undo: done.undo };
    },
    [change, currentUserId],
  );

  /** Saves the visit; `on` null clears it. */
  const book = useCallback((id: string, on: string | null, time: string | null) => change(id, () => ({ booked_on: on, booked_time: on ? time || null : null })), [change]);
  const setDue = useCallback((id: string, next_due: string | null) => change(id, () => ({ next_due })), [change]);
  const setRemind = useCallback((id: string, remind: boolean) => change(id, () => ({ remind })), [change]);
  const setState = useCallback((id: string, state: HealthState) => change(id, () => ({ state })), [change]);
  const share = useCallback(
    (id: string, userId: string, on: boolean) =>
      change(id, (c) => ({ shared_with: on ? [...new Set([...(c.shared_with ?? []), userId])] : (c.shared_with ?? []).filter((u) => u !== userId) })),
    [change],
  );

  /** Deletes it and returns its undo. */
  const remove = useCallback(
    (id: string) => {
      softDeleteRow(id);
      return () => patchRow(id, { deleted: false });
    },
    [softDeleteRow, patchRow],
  );

  return { loaded, checks, add, save, markDone, book, setDue, setRemind, setState, share, remove };
}

export type HealthApi = ReturnType<typeof useHealth>;

/** The Health page: its list for the person picked, the open check and the form. */
export function useHealthPage({
  groupId,
  currentUserId,
  profiles,
  groupMembers,
}: {
  groupId: string | undefined;
  currentUserId: string | null | undefined;
  profiles: MemberProfiles;
  groupMembers: readonly GroupMember[];
}) {
  const health = useHealth(groupId, currentUserId);
  const { checks } = health;
  const today = useToday();
  const viewer = useMemo<HealthViewer>(() => ({ me: currentUserId, profiles }), [currentUserId, profiles]);
  const members = useMemo(() => groupMembers.map((m) => m.user_id), [groupMembers]);
  const people = useMemo(() => healthPeople(checks, viewer), [checks, viewer]);
  const faces = useMemo(() => healthFaces(checks, profiles), [checks, profiles]);
  const names = useMemo(() => healthNames(checks), [checks]);

  const [picked, setPicked] = useState<string | null>(null);
  // Their last check is gone: back to everyone.
  const person = people.some((p) => p.key === picked) ? picked : null;
  const shown = useMemo(() => (person !== null ? checks.filter((c) => healthPersonKey(c) === person) : checks), [checks, person]);
  const groups = useMemo(() => healthGroups(shown, today), [shown, today]);
  const lede = useMemo(() => healthLede(shown, today, viewer), [shown, today, viewer]);

  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ check: HealthCheck | null } | null>(null);
  const opened = checks.find((c) => c.id === openId) ?? null;

  const finish = (check: HealthCheck) => {
    const done = health.markDone(check.id);
    if (!done) return;
    setOpenId(null);
    feel('success');
    undoToast(done.message, done.undo);
  };
  const remove = (check: HealthCheck) => {
    setOpenId(null);
    setForm(null);
    undoToast(`Deleted ${check.title}`, health.remove(check.id));
  };
  const edit = (check: HealthCheck) => setForm({ check });
  const menuOf = (check: HealthCheck, inSheet = false) =>
    healthRowMenu(
      check,
      {
        onOpen: inSheet ? undefined : () => setOpenId(check.id),
        // The sheet has its own Done button.
        onDone: inSheet ? undefined : () => finish(check),
        onShare: (userId, on) => void health.share(check.id, userId, on),
        onEdit: () => edit(check),
        onState: (state) => void health.setState(check.id, state),
        onDelete: () => remove(check),
      },
      viewer,
      members,
    );

  return {
    loaded: health.loaded,
    checks,
    today,
    viewer,
    faces,
    groups,
    lede,
    /** The people filter, left out while the checks are all for one person. */
    people: people.length > 1 ? [{ key: null, label: 'All' }, ...people] : [],
    person,
    setPerson: setPicked,
    openCheck: setOpenId as (id: string) => void,
    addNew: () => setForm({ check: null }),
    rowMenu: (check: HealthCheck) => menuOf(check),
    sheet: {
      check: opened,
      open: !!opened && !form,
      close: () => setOpenId(null),
      menu: opened ? menuOf(opened, true) : null,
      done: () => opened && finish(opened),
      book: (on: string | null, time: string | null) => opened && void health.book(opened.id, on, time),
      setDue: (on: string | null) => opened && void health.setDue(opened.id, on),
      setRemind: (on: boolean) => opened && void health.setRemind(opened.id, on),
    },
    form: {
      check: form?.check ?? null,
      open: !!form,
      names,
      members,
      viewer,
      onClose: () => setForm(null),
      onSave: (edited: HealthCheckEdit) => {
        if (form?.check) return health.save(form.check.id, edited);
        const id = health.add(edited);
        // A new check opens at once, so its referral and its clinic can go on it.
        if (id) setOpenId(id);
      },
      onDelete: form?.check && (form.check.created_by === currentUserId || !form.check.private) ? () => remove(form.check!) : undefined,
    },
  };
}

export type HealthPage = ReturnType<typeof useHealthPage>;
