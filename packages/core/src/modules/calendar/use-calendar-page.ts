'use client';

// The Calendar page, on web and phone: what it reads (each kind only while its
// module feature is on), one day's agenda, the "New..." chooser and the sheets
// for an event, a to-do and a viewing. Each app keeps its grids, its dates on
// screen and its own way to pick the home of a new viewing.

import { useCallback, useMemo, useState } from 'react';
import { appToast } from '../../app-toast';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { pageReady } from '../../data/page-ready';
import { agents$, apartments$, appointments$, costItems$, groupEvents$, householdTasks$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { toISODate } from '../../date-utils';
import { feel } from '../../feel';
import { useSheetValue } from '../../hooks/use-sheet-value';
import { useModules } from '../../modules-store';
import { visibleTo } from '../../privacy';
import { calendarRangeOf, useCalendarEntries } from '../../slots/calendar';
import { isTaskOwnerEnabled } from '../../task-modules';
import type { Appointment, GoogleCalendarEventWithAttribution, GroupEvent, HouseholdTask } from '../../types';
import { useViewings } from '../search/listings';
import type { CalendarApi } from './calendar-api';
import { calendarAgenda, calendarDayHasItems, entryEvents, type CalendarGridEvent } from './calendar-view';
import { eventTravelLegs } from './event-legs';
import { useCalendarOverlay } from './use-calendar-overlay';
import { useEventSave } from './use-event-save';

export interface CalendarPageInput {
  group: { id: string } | null | undefined;
  currentUserId: string | null;
  /** The household is still on its way. */
  loading: boolean;
  /** How long a sheet takes to slide away. 0 where sheets close at once. */
  exitMs?: number;
  api: CalendarApi;
  /** The days on screen, in order: pulled Google events cover these. Keep it stable between renders. */
  days: readonly Date[];
  /** Days other modules' entries are read for too, when a list shows more than `days`. */
  moreDays?: readonly Date[];
  /** Opens a route of the app: a module's own page, from its entry on a grid. */
  openHref: (href: string) => void;
  /** After a pulled event was dismissed or imported. */
  onEventClosed?: () => void;
}

const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/** One empty list for every render while Google Calendar is off, so memoised grids keep their memo. */
const NO_PULLED: GoogleCalendarEventWithAttribution[] = [];
const NO_DAYS: readonly Date[] = [];

export function useCalendarPage({ group, currentUserId, loading, exitMs, api, days, moreDays = NO_DAYS, openHref, onEventClosed }: CalendarPageInput) {
  const groupId = group?.id;
  const modules = useModules();
  // Each of these needs a second module (module-features.ts). Off, its store
  // is not read: an undefined group id gives the empty store.
  const shows = {
    tasks: modules.feature('calendar.tasks'),
    viewings: modules.feature('calendar.viewings'),
    google: modules.feature('calendar.google-events'),
    budget: modules.feature('calendar.budget'),
  };
  const homes$ = apartments$(shows.viewings ? groupId : undefined);
  const people$ = agents$(shows.viewings ? groupId : undefined);
  const viewings$ = appointments$(shows.viewings ? groupId : undefined);
  const tasks$ = householdTasks$(shows.tasks ? groupId : undefined);
  const events$ = groupEvents$(groupId);
  useReconnectSync(homes$);
  useReconnectSync(people$);
  useReconnectSync(viewings$);
  useReconnectSync(tasks$);
  useReconnectSync(events$);
  useReconnectSync(costItems$(shows.budget ? groupId : undefined));

  const apartments = useRows(homes$);
  const agents = useRows(people$);
  const appointments = useViewings(useRows(viewings$), apartments);
  // Other modules' entries (bin night, occasions), each gated on its own feature.
  const range = useMemo(() => calendarRangeOf([...days, ...moreDays]), [days, moreDays]);
  const entries = useCalendarEntries(groupId, currentUserId, range);
  const allTasks = useRows(tasks$);
  // A bill or document reminder whose module is off stays off the
  // calendar, and so does one an entry already stands for (a booked visit).
  const tasks = useMemo(() => {
    const shown = new Set(entries.flatMap((e) => e.standsFor ?? []));
    return allTasks.filter((t) => isTaskOwnerEnabled(t, modules.enabled) && (t.done || !t.template_key || !shown.has(t.template_key)));
  }, [allTasks, modules.enabled, entries]);
  const allEvents = useRows(events$);
  const groupEvents = useMemo(() => allEvents.filter(visibleTo('events', currentUserId)), [allEvents, currentUserId]);
  /** The trips between back-to-back events with places, each on the later one's agenda row. */
  const legs = useMemo(() => eventTravelLegs(groupEvents), [groupEvents]);
  const { writeRow: writeTask, softDeleteRow: deleteTask } = useStoreHelpers(tasks$, currentUserId);
  const { linkedCostOf, saveEvent, deleteEvent } = useEventSave(groupId, currentUserId, shows.budget);
  // The empty store never reports loaded, so only wait on stores in use.
  const loaded = useStoreLoaded(events$, ...(shows.viewings ? [homes$, viewings$] : []), ...(shows.tasks ? [tasks$] : []));

  const overlayTo = useMemo(() => {
    const to = new Date(days[days.length - 1]);
    to.setDate(to.getDate() + 1);
    return to;
  }, [days]);
  const overlay = useCalendarOverlay({
    api,
    enabled: shows.google,
    showViewings: shows.viewings,
    from: days[0],
    to: overlayTo,
    notifyError: (message) => appToast.error(message),
    onImported: () => feel('success'),
    onClosed: onEventClosed,
  });
  const calendarEvents = overlay.connected ? overlay.events : NO_PULLED;

  /** The household's events and other modules' appointments: what the grids draw and the dots and counts hold. */
  const gridEvents = useMemo<CalendarGridEvent[]>(() => {
    const booked = groupId ? entryEvents(entries, groupId) : [];
    return booked.length ? [...groupEvents, ...booked] : groupEvents;
  }, [groupEvents, entries, groupId]);
  const sources = useMemo(() => ({ appointments, groupEvents: gridEvents, tasks, calendarEvents }), [appointments, gridEvents, tasks, calendarEvents]);
  const dayHasItems = useCallback((day: Date) => calendarDayHasItems(day, sources), [sources]);
  const agendaOn = useCallback((day: Date) => calendarAgenda(day, { ...sources, groupEvents, apartments, entries }), [sources, groupEvents, apartments, entries]);

  // An empty value is a new event or to-do.
  const eventSheet = useSheetValue<{ event?: GroupEvent }>({ exitMs });
  const taskSheet = useSheetValue<{ task?: HouseholdTask }>({ exitMs });
  const viewingSheet = useSheetValue<Appointment>({ exitMs });
  /** Booking a viewing. No home yet when the form itself picks it. */
  const bookingSheet = useSheetValue<{ apartmentId: string | null; at: Date | null }>({ exitMs });

  const [at, setAt] = useState<Date | null>(null);
  const [choosing, setChoosing] = useState(false);
  const newEvent = () => {
    setChoosing(false);
    eventSheet.show({});
  };
  /** Remembers the slot. With one thing to add it opens that at once and returns false: there is nothing to choose. */
  const startAt = (slot: Date | null): boolean => {
    setAt(slot);
    if (shows.tasks || shows.viewings) return true;
    newEvent();
    return false;
  };
  const slotOf = (editing: unknown) => (at && !editing ? { date: toISODate(at), time: clock(at) } : { date: undefined, time: undefined });

  const event = eventSheet.value?.event;
  const task = taskSheet.value?.task;
  return {
    ready: !loading && pageReady(loaded, appointments, groupEvents, tasks),
    shows,
    apartments,
    agents,
    appointments,
    groupEvents: gridEvents,
    tasks,
    /** Pulled Google events; none while Google Calendar is not connected. */
    calendarEvents,
    entries,
    legs,
    legOf: (eventId: string) => legs.find((l) => l.toId === eventId),
    sources,
    dayHasItems,
    agendaOn,
    overlay,
    deleteEvent,

    openEvent: (shown: CalendarGridEvent) => (shown.entry ? openHref(shown.entry.href) : eventSheet.show({ event: shown })),
    openTask: (shown: HouseholdTask) => taskSheet.show({ task: shown }),
    openViewing: viewingSheet.show,

    /** "New...": an event, a viewing or a to-do in the slot `at`. */
    chooser: {
      open: choosing,
      at,
      startAt,
      show: (slot: Date) => {
        if (startAt(slot)) setChoosing(true);
      },
      setOpen: setChoosing,
      newEvent,
      newTask: () => {
        setChoosing(false);
        taskSheet.show({});
      },
    },
    eventSheet: {
      shown: !!eventSheet.value,
      open: eventSheet.open,
      key: eventSheet.key,
      close: () => eventSheet.hide(),
      event,
      ...slotOf(event),
      costCents: linkedCostOf(event)?.amount ?? null,
      save: (saved: GroupEvent, costCents: number | null | undefined) => eventSheet.save(() => saveEvent(saved, costCents)),
      /** The event's Budget line goes with it. */
      remove: (id: string) => eventSheet.save(() => event?.id === id && deleteEvent(event)),
    },
    taskSheet: {
      shown: !!taskSheet.value,
      open: taskSheet.open,
      key: taskSheet.key,
      close: () => taskSheet.hide(),
      task,
      ...slotOf(task),
      save: (saved: HouseholdTask) => taskSheet.save(() => writeTask(saved)),
      remove: (id: string) => taskSheet.save(() => deleteTask(id)),
    },
    viewingSheet,
    bookingSheet,
  };
}

export type CalendarPage = ReturnType<typeof useCalendarPage>;
