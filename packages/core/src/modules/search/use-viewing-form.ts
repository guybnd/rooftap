'use client';

// Booking or editing a viewing, for every form that does it: the calendar, the
// Appointments page, a home's own page and its card, on web and phone. The
// form reads the home and its agent itself, and saves the length for next time.

import { useState } from 'react';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { envRandomUUID } from '../../data/store-environment';
import { agents$, apartments$, appointments$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { formatRelativeDay, toISODate } from '../../date-utils';
import { useSheetValue } from '../../hooks/use-sheet-value';
import type { Appointment, UserSettings } from '../../types';
import { useSaveSettings } from '../../use-user-setting';
import { pickAgentColor } from '../calendar/calendar-overlap';
import { appointmentClockTime, toggledViewedStatus } from './appointments-view';
import { useViewings } from './listings';

/** How long a viewing takes until this person picks another length. */
const DEFAULT_MINUTES = 20;
/** The hour a new viewing starts at when no slot was picked. */
const DEFAULT_HOUR = 9;

export const VIEWING_MINUTES = [15, 30, 45, 60] as const;

export const VIEWING_STATUSES: { value: Appointment['status']; label: string }[] = [
  { value: 'scheduled', label: 'Active' },
  { value: 'viewed', label: 'Viewed' },
  { value: 'optional', label: 'Optional' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'rebook', label: 'Rebook' },
];

/** The length this person's viewings take. */
export function viewingMinutes(settings: Pick<UserSettings, 'appointment_duration_minutes'> | null | undefined): number {
  return settings?.appointment_duration_minutes ?? DEFAULT_MINUTES;
}

const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export interface ViewingFormInput {
  groupId: string | undefined;
  currentUserId: string | null;
  userSettings: Pick<UserSettings, 'appointment_duration_minutes'> | null | undefined;
  /** The viewing to edit. Leave it out to book one. */
  appointment?: Appointment | null;
  /** The home to view. A form that picks it starts with null. */
  apartmentId: string | null;
  /** The slot a new viewing starts in. */
  at?: Date | null;
}

export function useViewingForm({ groupId, currentUserId, userSettings, appointment, apartmentId, at }: ViewingFormInput) {
  const viewings$ = appointments$(groupId);
  const homes$ = apartments$(groupId);
  const people$ = agents$(groupId);
  useReconnectSync(viewings$);
  useReconnectSync(homes$);
  useReconnectSync(people$);
  const { writeRow: writeViewing, softDeleteRow: removeViewing } = useStoreHelpers(viewings$, currentUserId);
  const { patchRow: patchHome } = useStoreHelpers(homes$, currentUserId);
  const { writeRow: writeAgent, patchRow: patchAgent } = useStoreHelpers(people$, currentUserId);
  const homes = useRows(homes$);
  const agents = useRows(people$);
  const { save: saveSettings } = useSaveSettings();

  const [opened] = useState(appointment ?? null);
  const [pickedId, setPickedId] = useState(apartmentId);
  const [start] = useState(() => (appointment ? new Date(appointment.scheduled_at) : at ?? null));
  const [date, setDate] = useState(() => toISODate(start ?? new Date()));
  const [time, setTime] = useState(() => (start ? clock(start) : clock(new Date(2000, 0, 1, DEFAULT_HOUR))));
  const savedMinutes = viewingMinutes(userSettings);
  const [minutes, setMinutes] = useState(savedMinutes);
  const [notes, setNotes] = useState(appointment?.notes ?? '');
  const [status, setStatus] = useState<Appointment['status']>(appointment?.status ?? 'scheduled');
  const [agentName, setAgentName] = useState('');
  const [agentPhone, setAgentPhone] = useState('');

  const home = homes.find((a) => a.id === pickedId) ?? null;
  const agent = home?.agent_id ? agents.find((a) => a.id === home.agent_id) ?? null : null;
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const when = new Date(y, m - 1, d, h, min);
  /** Only a new viewing of a home with no agent yet asks who shows it. */
  const asksAgent = !opened && !!home && !agent;

  /** The agent typed: the one with that name, with the new phone number, else a new one. */
  const keepAgent = (homeId: string, group: string, user: string) => {
    const name = agentName.trim();
    const phone = agentPhone.trim() || null;
    const known = agents.find((a) => (a.name ?? '').toLowerCase() === name.toLowerCase());
    const id = known?.id ?? envRandomUUID();
    if (!known) {
      writeAgent({
        id,
        user_id: user,
        group_id: group,
        name,
        phone,
        color: pickAgentColor(agents),
        notes: null,
        deleted: false,
        // Null times mark it new for the store.
        created_at: null as unknown as string,
        updated_at: null as unknown as string,
      });
    } else if (phone && phone !== known.phone) {
      patchAgent(known.id, { phone });
    }
    patchHome(homeId, { agent_id: id });
  };

  return {
    editing: !!opened,
    home,
    agent,
    pickHome: (id: string) => {
      setPickedId(id);
      setAgentName('');
      setAgentPhone('');
    },
    date,
    /** Ignores a cleared field: a viewing always has a day. */
    setDate: (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && setDate(iso),
    time,
    setTime: (hm: string) => /^\d{1,2}:\d{2}$/.test(hm) && setTime(hm),
    when,
    minutes,
    setMinutes,
    status,
    setStatus,
    notes,
    setNotes,
    asksAgent,
    agentName,
    setAgentName,
    agentPhone,
    setAgentPhone,
    canSave: !!pickedId,
    /** What saving writes, to run once the form has closed; null while there is nothing to save. */
    submit: (): (() => void) | null => {
      if (!groupId || !currentUserId || !pickedId) return null;
      const fields = { scheduled_at: when.toISOString(), notes: notes || null, status };
      return () => {
        if (minutes !== savedMinutes) void saveSettings({ appointment_duration_minutes: minutes });
        if (asksAgent && agentName.trim()) keepAgent(pickedId, groupId, currentUserId);
        if (opened) {
          writeViewing(mergeEdit(liveRow(appointments$, opened), opened, { ...opened, ...fields }));
          return;
        }
        writeViewing({
          id: envRandomUUID(),
          user_id: currentUserId,
          group_id: groupId,
          apartment_id: pickedId,
          ...fields,
          deleted: false,
          created_at: null as unknown as string,
          updated_at: null as unknown as string,
        });
      };
    },
    /** What removing it writes; null for a new one. */
    remove: opened ? () => removeViewing(opened.id) : null,
  };
}

export type ViewingForm = ReturnType<typeof useViewingForm>;

/** A home's own viewing, on its page: when it is, whether it was seen, and the sheet that books or edits it. */
export function useHomeViewing(input: { groupId: string | undefined; currentUserId: string | null; apartmentId: string; exitMs?: number }) {
  const viewings$ = appointments$(input.groupId);
  useReconnectSync(viewings$);
  const { patchRow } = useStoreHelpers(viewings$, input.currentUserId);
  const viewing = useViewings(useRows(viewings$), useRows(apartments$(input.groupId))).find((a) => a.apartment_id === input.apartmentId) ?? null;
  const sheet = useSheetValue<true>({ exitMs: input.exitMs });
  const at = viewing && new Date(viewing.scheduled_at);
  return {
    viewing,
    /** A relative day and a clock time: "Tomorrow · 10:30 AM". */
    when: at && `${formatRelativeDay(at)} · ${appointmentClockTime(at)}`,
    viewed: viewing?.status === 'viewed',
    toggleViewed: () => viewing && patchRow(viewing.id, { status: toggledViewedStatus(viewing.status) }),
    sheet: { open: sheet.open, key: sheet.key, show: () => sheet.show(true), close: () => sheet.hide(), save: sheet.save },
  };
}
