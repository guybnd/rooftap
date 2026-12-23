'use client';

// The event sheet's logic, for both apps' sheets: the form, filling it from a
// link or a ticket, how long it lasts, reminders, who it is for, the forecast
// and travel lines, and its tickets. Each app draws the fields and picks files.

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Document, Group, GroupEvent, UserSettings } from '../../types';
import { appToast } from '../../app-toast';
import { toggleAssignee } from '../../assignees';
import { envRandomUUID } from '../../data/store-environment';
import { localDateTimeToISO, todayISO } from '../../date-utils';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { groupEvents$ } from '../../data/stores/events-store';
import { useItemForm } from '../../hooks/use-item-form';
import { displayLocale } from '../../locale';
import { useModules } from '../../modules-store';
import type { EventParseResult } from './calendar-parts';
import { eventDurationChoice, eventDurationMinutes, eventEndText, withEventDuration, withEventStart } from './event-duration';
import { eventFromForm, initialEventForm, type EventForm } from './event-form';
import { applyParsedEvent, looksLikeEventLink, type ParsedEventDetails } from './event-import';
import type { EventReader, ReadTicket } from './event-reader';
import { addReminderDay, customReminderDays, parseReminderDays, toggleReminderDay } from './event-reminders';
import { leaveAlertMinutes, travelHint } from './event-travel';
import { useEventForecastText, useEventTravelMinutes, type EventLookups } from './use-event-lookups';
import { useEventTickets } from './use-event-tickets';

interface EventFormState extends EventForm {
  /** The custom reminder's box is open, and what is typed in it. */
  reminderOpen: boolean;
  reminderText: string;
  /** Someone asked for an end of their own. */
  customEnd: boolean;
  /** The page to fill the event from. */
  link: string;
}

type Trip = Pick<GroupEvent, 'is_all_day' | 'location' | 'travel_mode' | 'travel_minutes'>;

/**
 * The trip of an event two people edited. Its minutes belong to one place and
 * one way of travel, so they come from the side that has both: this form, or
 * the event as it is now. Neither has them: unknown, until the next lookup.
 * An all-day event has no trip.
 */
function travelOf(merged: Trip, saved: Trip, live: Trip): Pick<GroupEvent, 'travel_mode' | 'travel_minutes'> {
  const travel_mode = merged.is_all_day ? null : merged.travel_mode ?? null;
  const known = travel_mode && [saved, live].find((e) => (e.location ?? null) === (merged.location ?? null) && (e.travel_mode ?? null) === travel_mode);
  return { travel_mode, travel_minutes: known ? known.travel_minutes ?? null : null };
}

export function useEventForm({
  open,
  event,
  groupId,
  household,
  userSettings,
  memberCount,
  defaultDate,
  defaultTime,
  showBudget = false,
  costCents = null,
  details = null,
  tickets: firstTickets,
  lookups,
  reader,
  getClient,
  onSave,
  onClose,
}: {
  open: boolean;
  /** Edit this one; omit to add. */
  event?: GroupEvent;
  groupId: string;
  /** Its home is where a trip starts. */
  household: Pick<Group, 'home_lat' | 'home_lng'> | null | undefined;
  userSettings: UserSettings | null | undefined;
  memberCount: number;
  /** What a new event starts with. Ignored when editing. */
  defaultDate?: string;
  defaultTime?: string;
  /** The Cost row ('calendar.budget'), and the event's Budget line in cents. */
  showBudget?: boolean;
  costCents?: number | null;
  /** A new event made from a document: what was read from it, and the document. */
  details?: ParsedEventDetails | null;
  tickets?: readonly Document[] | null;
  lookups: EventLookups;
  reader: EventReader;
  getClient: () => SupabaseClient;
  /** `costCents` is null for no cost, and undefined when an edit left the cost alone. */
  onSave: (event: GroupEvent, costCents: number | null | undefined) => void;
  onClose: () => void;
}) {
  const modules = useModules();
  const showDocuments = modules.feature('calendar.event-documents');
  // Who it is for needs the events.assigned_to column. Several people need the
  // assignees list: an older server keeps one.
  const hasWho = modules.server('calendar.event-assignee');
  const assigneeList = modules.server('household.assignees');

  const filled = <T extends EventForm>(form: T, from: ParsedEventDetails): T => ({
    ...applyParsedEvent(form, from),
    cost: showBudget && from.price_total !== undefined && !form.cost ? from.price_total : form.cost,
  });

  const { form, start: opened, set, update } = useItemForm<EventFormState>(open, () => {
    const start = initialEventForm(event, {
      defaultDate,
      defaultTime,
      costCents,
      hasHome: household?.home_lat != null && household?.home_lng != null,
    });
    return { ...(event || !details ? start : filled(start, details)), reminderOpen: false, reminderText: '', customEnd: false, link: '' };
  });

  const tickets = useEventTickets({ open, enabled: showDocuments, groupId, eventId: event?.id ?? null, first: firstTickets, getClient });

  // ── Fill from a link or a ticket ─────────────────────────────────────────
  const [filling, setFilling] = useState<'link' | 'ticket' | null>(null);

  const applyRead = (result: EventParseResult): boolean => {
    if (!result.ok) {
      appToast.error(result.error);
      return false;
    }
    update((f) => filled(f, result.details));
    appToast.success('Filled in from what we found. Check it over before saving.');
    return true;
  };

  const fillFromLink = async () => {
    if (!looksLikeEventLink(form.link)) {
      appToast.error('Paste a link to the event page.');
      return;
    }
    setFilling('link');
    try {
      applyRead(await reader.link(form.link));
    } finally {
      setFilling(null);
    }
  };

  /** `read` picks and reads a ticket; null when nothing was picked. */
  const fillFromTicket = async (read: () => Promise<ReadTicket | null>) => {
    setFilling('ticket');
    try {
      const ticket = await read();
      if (!ticket) return;
      if (!applyRead(ticket.result) || !showDocuments || !ticket.file) return;
      // A ticket that filled the form is kept with the event.
      try {
        await tickets.keep(ticket.file);
      } catch {
        appToast.error("Filled in, but the ticket couldn't be saved to Documents.");
      }
    } catch {
      appToast.error("Couldn't open that file. Try a photo, PDF or calendar file.");
    } finally {
      setFilling(null);
    }
  };

  // ── When and how long (event-duration.ts) ────────────────────────────────
  const startDate = form.start_date || todayISO();
  const startTime = form.start_time || '09:00';
  const picked = eventDurationChoice(form);
  const customEnd = !form.is_all_day && (form.customEnd || picked === 'custom');

  /** Picking the chosen length again clears it (no end time). */
  const pickDuration = (minutes: number | 'all-day') =>
    update((f) => ({ ...withEventDuration(f, eventDurationChoice(f) === minutes ? null : minutes), customEnd: false }));
  const toggleCustomEnd = () =>
    update((f) =>
      customEnd
        ? { ...withEventDuration(f, null), customEnd: false }
        : { ...withEventDuration(f, eventDurationMinutes(f) ?? 60), customEnd: true }
    );

  // ── Reminders ────────────────────────────────────────────────────────────
  const reminderDays = parseReminderDays(form.reminderText);
  const addReminder = () => {
    if (reminderDays == null) return false;
    update((f) => ({ ...f, reminder_days: addReminderDay(f.reminder_days, reminderDays), reminderText: '', reminderOpen: false }));
    return true;
  };

  // ── Weather and travel, for the place as typed ───────────────────────────
  const forecast = useEventForecastText(
    lookups,
    open && form.start_date
      ? {
          starts_at: localDateTimeToISO(form.start_date, form.is_all_day ? '00:00' : startTime),
          is_all_day: form.is_all_day,
          location: form.location,
        }
      : null,
    household,
    600
  );
  const travel = useEventTravelMinutes(lookups, form.location, form.is_all_day ? null : form.travel_mode, household);

  const canSubmit = !!form.title.trim();
  const submit = () => {
    const live = event && liveRow(groupEvents$, event);
    const row = (f: EventFormState, travelMinutes?: number | null) =>
      eventFromForm(f, { event: live, groupId, newId: envRandomUUID(), showBudget, travelMinutes, assignees: hasWho, assigneeList });
    const saved = row(form, travel.minutes);
    if (!saved) return;
    const before = live ? row(opened) : null;
    if (live && before) {
      const merged = mergeEdit(live, before.event, saved.event, [['starts_at', 'ends_at', 'is_all_day'], ['assigned_to', 'assignees']]);
      onSave({ ...merged, ...travelOf(merged, saved.event, live) }, saved.costCents === before.costCents ? undefined : saved.costCents);
    } else {
      onSave(saved.event, saved.costCents);
    }
    if (!event) tickets.linkPending(saved.event.id);
    onClose();
  };

  return {
    form,
    set,
    filling,
    fillFromLink,
    fillFromTicket,
    /** Who the event is for shows when there is someone else to pick. */
    showWho: hasWho && memberCount > 1,
    /** '' is everyone. */
    pickPerson: (id: string) =>
      update((f) => ({
        ...f,
        assignees: !id ? [] : assigneeList ? toggleAssignee(f.assignees, id) : f.assignees[0] === id ? [] : [id],
      })),
    startDate,
    startTime,
    /** The end moves with the start. */
    setStart: (date: string, time: string) => update((f) => withEventStart(f, date, time)),
    /** The chosen length, or null while the end is a custom one. */
    duration: customEnd ? null : picked,
    customEnd,
    pickDuration,
    toggleCustomEnd,
    endText: eventEndText({ ...form, start_date: startDate, start_time: startTime }) ?? undefined,
    toggleReminder: (days: number) => update((f) => ({ ...f, reminder_days: toggleReminderDay(f.reminder_days, days) })),
    /** Reminders that are none of the usual ones. */
    otherReminders: customReminderDays(form.reminder_days),
    canAddReminder: reminderDays != null,
    reminderWrong: form.reminderOpen && form.reminderText.trim() !== '' && reminderDays == null,
    addReminder,
    forecastHint: forecast ? `Forecast: ${forecast}` : undefined,
    travelHint: travelHint({
      mode: form.travel_mode,
      hasHome: travel.hasHome,
      hasPlace: !!form.location.trim(),
      minutes: travel.minutes,
      startsAt: localDateTimeToISO(startDate, startTime),
      alertMinutes: leaveAlertMinutes(userSettings),
      formatClock: (d) => d.toLocaleTimeString(displayLocale(), { hour: 'numeric', minute: '2-digit' }),
    }),
    costHint: form.cost ? 'Kept in the Budget as Going out.' : 'Add what the tickets cost to keep it in the Budget.',
    showDocuments,
    tickets,
    canSubmit,
    submit,
  };
}
