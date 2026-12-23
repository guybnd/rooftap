// The calendar's event form, shared by both apps' event editors: what a new or
// existing event opens with, and the event a filled form saves as. Each app
// keeps its own fields, fill-from-link flow, toasts and tickets.
import type { EventCategory, GroupEvent } from '../../types';
import { eventDays } from '../../event-days';
import { addDaysISO, daysBetweenISO, localDateOf, localDateTimeToISO, localTimeOf, todayISO } from '../../date-utils';
import type { EventFormFields } from './event-import';
import { allDayLastDay } from './event-duration';
import { eventReminderDays } from './event-reminders';
import { assigneePatch, assigneesOf } from '../../assignees';
import type { TravelMode } from './event-travel';

export interface EventForm extends EventFormFields {
  private: boolean;
  /** Who the event is for, first picked first; [] = everyone. */
  assignees: string[];
  reminder_days: number[];
  /** Dollars on the form; the Budget keeps cents. */
  cost: number | null;
  travel_mode: TravelMode | null;
}

export interface EventFormDefaults {
  /** YYYY-MM-DD a new event starts on (else today). */
  defaultDate?: string;
  /** HH:MM a new event starts at (else 9 AM). */
  defaultTime?: string;
  /** The event's Budget line, in cents. */
  costCents?: number | null;
  /** The household's home is set: a new event starts on Drive for time to leave. */
  hasHome: boolean;
}

/** The form an event opens with: the event's own values, or a new event's defaults. */
export function initialEventForm(event: GroupEvent | null | undefined, defaults: EventFormDefaults): EventForm {
  const { defaultDate, defaultTime, costCents = null, hasHome } = defaults;
  return {
    title: event?.title || '',
    category: (event?.category ?? 'general') as EventCategory,
    private: event?.private ?? false,
    assignees: event ? assigneesOf(event) : [],
    start_date: event ? eventDays(event).first : defaultDate || todayISO(),
    start_time: event ? localTimeOf(event.starts_at) : defaultTime || '09:00',
    end_date: event?.ends_at ? localDateOf(event.ends_at) : '',
    end_time: event?.ends_at ? localTimeOf(event.ends_at) : '',
    is_all_day: event?.is_all_day ?? false,
    location: event?.location || '',
    notes: event?.notes || '',
    reminder_days: eventReminderDays(event ?? {}),
    cost: costCents != null ? costCents / 100 : null,
    travel_mode: event ? event.travel_mode ?? null : hasHome ? 'drive' : null,
  };
}

export interface EventSaveContext {
  /** The event being edited, or null for a new one. */
  event: GroupEvent | null | undefined;
  groupId: string;
  /** The id a new event takes. */
  newId: string;
  /** The 'calendar.budget' module feature: off, no Budget line. */
  showBudget: boolean;
  /** The travel lookup's answer: `undefined` while loading, `null` when unknown. */
  travelMinutes: number | null | undefined;
  /** The server has events.assigned_to ('calendar.event-assignee'); off, the field isn't written. */
  assignees?: boolean;
  /** The server has events.assignees ('household.assignees'); off, only the first person is kept. */
  assigneeList?: boolean;
}

/**
 * When the filled form ends. An all-day event over several days ends on the day
 * a calendar file or link filled in. Else the form has no end for it, so a trip
 * keeps the days it was saved with, counted from wherever it starts now.
 */
function endsAt(form: EventForm, startDate: string, event: GroupEvent | null | undefined): string | null {
  if (!form.is_all_day) return form.end_date && form.end_time ? localDateTimeToISO(form.end_date, form.end_time) : null;
  const last = allDayLastDay({ ...form, start_date: startDate });
  if (last) return localDateTimeToISO(addDaysISO(last, 1), '00:00');
  if (!event?.is_all_day || !event.ends_at) return null;
  const saved = eventDays(event);
  return localDateTimeToISO(addDaysISO(startDate, daysBetweenISO(saved.first, saved.last) + 1), '00:00');
}

/**
 * The event a form saves as, and its Budget line in cents (null = none).
 * Null when the form has no title. A trip whose lookup is still loading keeps
 * the saved minutes while its place and mode haven't changed.
 */
export function eventFromForm(form: EventForm, ctx: EventSaveContext): { event: GroupEvent; costCents: number | null } | null {
  const title = form.title.trim();
  if (!title) return null;
  const { event, travelMinutes } = ctx;
  const startDate = form.start_date || todayISO();
  const travelMode = form.is_all_day ? null : form.travel_mode;
  const travel_minutes = !travelMode
    ? null
    : typeof travelMinutes === 'number'
      ? travelMinutes
      : travelMinutes === undefined && travelMode === event?.travel_mode && form.location.trim() === (event?.location ?? '')
        ? event?.travel_minutes ?? null
        : null;
  const fields = {
    title,
    category: form.category,
    starts_at: localDateTimeToISO(startDate, form.is_all_day ? '00:00' : form.start_time || '09:00'),
    ends_at: endsAt(form, startDate, event),
    is_all_day: form.is_all_day,
    location: form.location.trim() || null,
    notes: form.notes.trim() || null,
    private: form.private,
    reminder_days: form.reminder_days,
    travel_mode: travelMode,
    travel_minutes,
    ...(ctx.assignees ? assigneePatch(form.assignees, !!ctx.assigneeList) : {}),
  };
  const costCents = ctx.showBudget && form.cost ? Math.round(form.cost * 100) : null;
  if (event) return { event: { ...event, ...fields }, costCents };
  return {
    event: {
      id: ctx.newId,
      group_id: ctx.groupId,
      created_by: null, // useStoreHelpers.writeRow fills this from currentUserId
      ...fields,
      deleted: false,
      created_at: null as unknown as string,
      updated_at: null as unknown as string,
    },
    costCents,
  };
}
