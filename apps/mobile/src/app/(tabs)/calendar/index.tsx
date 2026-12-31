// HOUP-87: native Calendar — Day + Agenda, live data via HOUP-86's native
// StoreEnvironment + useDataCache() provider. Faithful-but-focused scope per
// the approved (and re-grounded, see the ticket's pinned comment) plan:
// the three overlap-layout algorithms live in @homeup/core (day-grid.tsx),
// all three embedded modals work (AppointmentModal/HouseholdTaskModal reused
// verbatim from HOUP-81, EventModal ported here), week-strip swipe + slot
// long-press are real gestures. The desktop 7-col hour grid stays web-only.
//
// Google Calendar sync overlay (connection status, imported events, the
// event detail sheet, dismiss/import/share) lands here via HOUP-100, once
// getSessionUser() (apps/web/src/lib/supabase/session.ts) accepted a Bearer
// fallback. EventModal's document-attachment section is deferred to HOUP-90
// (no attachment UI at all here yet — nothing to guard until that lands).
//
// HOUP-208 audit: deliberately NOT migrated to FlashList. Day view renders a
// time-grid (`DayGrid`), not a row list; Agenda view is scoped to the
// selected day only (core `calendarAgenda`). Neither is an unbounded scrolling
// list — both are bounded to "one day's worth of items," so virtualization
// has nothing to save.
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import {
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutList,
  ListPlus,
  Plus,
} from '@homeup/ui/src/icons';
import { Text, ActionMenu, ArriveView, type ActionMenuAnchor, BottomSheet, Button, HeroLede, Input, MonthDatePicker, ScreenBackground, SegmentedControl, cn, haptics, GroupLabel, SkeletonPage } from '@homeup/ui';
import {
  useCalendarPage,
  viewingMinutes,
  type CalendarEntry,
  CALENDAR_DEFAULT_HOUR,
  CALENDAR_SPAN_OPTIONS,
  calendarAddPhrase,
  calendarOpenHour,
  calendarSpanDays,
  calendarSpanLabel,
  calendarSpanLede,
  monthGridDays,
  shiftCalendarDate,
  type CalendarSpan,
  filterApartments,
  getEventsForDay,
  getWeekDays,
  heroDayLabel,
  isSameLocalDay,
  toISODate,
  type HouseholdTask,
  useDayTurn,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useOpenRoute } from '@/lib/tab-routes';
import { NoGroupScreen } from '@/components/no-group-screen';
import { AppointmentModal } from '@/features/appointments/appointment-modal';
import { HouseholdTaskModal } from '@/features/tasks/household-task-modal';
import { useOpenLink } from '@/lib/use-open-link';
import { EventModal } from '@/features/calendar/event-modal';
import { AllDayBand, DayGrid, SLOT_HEIGHT } from '@/features/calendar/day-grid';
import { AgendaList } from '@/features/calendar/agenda-list';
import { MonthView } from '@/features/calendar/month-view';
import { WeekView, WEEK_SLOT_HEIGHT } from '@/features/calendar/week-view';
import { CalendarEventSheet } from '@/features/calendar/calendar-event-sheet';
import { calendarApi } from '@/features/calendar/calendar-api';
import { ModuleSettingsButton } from '@/features/settings/module-settings-sheet';
import { setTaskDone } from '@homeup/core';
import { FOCUS_SCROLL_DELAY_MS, useFocusId } from '@/components/focus-flash';
import { displayLocale } from '@homeup/core';

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function CalendarSectionScreen() {
  const insets = useSafeAreaInsets();
  const { group, currentUserId, userSettings, groupMembers, memberProfiles, loading: cacheLoading } = useDataCache();
  const openRoute = useOpenRoute();
  // A slot entry (bin night, an occasion) opens its module's screen.
  const openEntry = React.useCallback((entry: CalendarEntry) => openRoute(entry.href), [openRoute]);

  const [currentDate, setCurrentDate] = React.useState(() => new Date());
  // Left on today, the screen moves on with the day; a picked day stays.
  useDayTurn((was) => setCurrentDate((d) => (toISODate(d) === was ? new Date() : d)));
  // A reminder push opens /calendar?date=YYYY-MM-DD on the event's day.
  const dateParam = useLocalSearchParams<{ date?: string }>().date;
  React.useEffect(() => {
    const m = dateParam ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateParam) : null;
    if (m) setCurrentDate(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  }, [dateParam]);
  // Day, Week or Month (Week by default), each as a calendar grid or, with
  // the list toggle, as an agenda of the same span.
  const [span, setSpan] = React.useState<CalendarSpan>('week');
  const [listMode, setListMode] = React.useState(false);
  const showDayGrid = span === 'day' && !listMode;
  const [datePickerOpen, setDatePickerOpen] = React.useState(false);

  // The header "+" pops a small menu out of itself instead of the bottom sheet.
  const addButtonRef = React.useRef<View>(null);
  const [addMenuAnchor, setAddMenuAnchor] = React.useState<ActionMenuAnchor | null>(null);

  const [apartmentPickerOpen, setApartmentPickerOpen] = React.useState(false);
  const [apartmentSearch, setApartmentSearch] = React.useState('');

  const weekDays = React.useMemo(() => getWeekDays(currentDate), [currentDate]);
  // The month grid shows whole weeks either side of the month, so it fetches those too.
  const overlayDays = React.useMemo(
    () => (span === 'month' ? monthGridDays(currentDate) : weekDays),
    [span, currentDate, weekDays]
  );
  const spanDays = React.useMemo(() => calendarSpanDays(span, currentDate), [span, currentDate]);
  const page = useCalendarPage({ group, currentUserId, loading: cacheLoading, api: calendarApi, days: overlayDays, moreDays: spanDays, openHref: openRoute });
  const { shows, apartments, appointments, groupEvents, calendarEvents, legs, agendaOn, dayHasItems, overlay, chooser, eventSheet, taskSheet, viewingSheet, bookingSheet, openEvent, openTask } = page;
  const openAppointment = viewingSheet.show;
  const durationMinutes = viewingMinutes(userSettings);

  const shiftSpan = React.useCallback(
    (step: number) => setCurrentDate((d) => shiftCalendarDate(span, d, step)),
    [span]
  );
  // Swiping the week or month grid sideways moves to the next or previous one.
  // Memoised: a new gesture object each render made the detector reconfigure it on every render.
  const spanPan = React.useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-16, 16])
        .failOffsetY([-12, 12])
        .onEnd((e) => {
          'worklet';
          if (e.translationX > 50) runOnJS(shiftSpan)(-1);
          else if (e.translationX < -50) runOnJS(shiftSpan)(1);
        }),
    [shiftSpan]
  );

  const shiftWeek = React.useCallback((days: number) => {
    setCurrentDate((d) => {
      const next = new Date(d);
      next.setDate(d.getDate() + days);
      return next;
    });
  }, []);

  const weekPan = React.useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-16, 16])
        .failOffsetY([-12, 12])
        .onEnd((e) => {
          'worklet';
          if (e.translationX > 50) runOnJS(shiftWeek)(-7);
          else if (e.translationX < -50) runOnJS(shiftWeek)(7);
        }),
    [shiftWeek]
  );

  const dayAppointments = React.useMemo(
    () => appointments.filter((a) => isSameLocalDay(new Date(a.scheduled_at), currentDate)),
    [appointments, currentDate]
  );
  // Multi-day/spanning group events render on every day they span, not just
  // their start day (HOUP-112) — same @homeup/core helper web's calendar page
  // uses, so both platforms share one implementation.
  const dayGroupEvents = React.useMemo(
    () => getEventsForDay(groupEvents, currentDate),
    [groupEvents, currentDate]
  );

  const dayCalendarEvents = React.useMemo(() => getEventsForDay(calendarEvents, currentDate), [calendarEvents, currentDate]);
  const agendaItems = React.useMemo(() => agendaOn(currentDate), [agendaOn, currentDate]);

  // Day view opens scrolled to roughly the current time when viewing today,
  // instead of the top of a mostly-empty morning, or to the day's first item
  // for any other day, or to 8 AM for an empty one (mirrors apps/web's
  // columnRef scroll effect, HOUP-112).
  const dayScrollRef = React.useRef<ScrollView>(null);
  React.useEffect(() => {
    if (!showDayGrid) return;
    const offsetHours = calendarOpenHour([currentDate], {
      appointments: dayAppointments,
      calendarEvents: dayCalendarEvents,
      groupEvents: dayGroupEvents,
    });
    dayScrollRef.current?.scrollTo({ y: offsetHours * SLOT_HEIGHT, animated: false });
  }, [currentDate, dayAppointments, dayCalendarEvents, dayGroupEvents, showDayGrid]);

  // The week grid opens on the current hour this week, or 8 AM any other week.
  const weekScrollRef = React.useRef<ScrollView>(null);
  const weekKey = toISODate(weekDays[0]);
  React.useEffect(() => {
    if (span !== 'week' || listMode) return;
    const now = new Date();
    const thisWeek = weekDays.some((d) => isSameLocalDay(d, now));
    const hours = thisWeek ? Math.max(0, now.getHours() + now.getMinutes() / 60 - 1) : CALENDAR_DEFAULT_HOUR;
    // After layout, so the ScrollView has its content height.
    requestAnimationFrame(() => weekScrollRef.current?.scrollTo({ y: hours * WEEK_SLOT_HEIGHT, animated: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [span, listMode, weekKey]);

  // A link to one event (?date=<day>&focus=<id>, the Assistant's rows): the date
  // param picks its day; here the grid scrolls to its hour, after the open-hour scroll.
  const focusId = useFocusId();
  const focusEvent = focusId ? groupEvents.find((e) => e.id === focusId) ?? null : null;
  const focusScrolled = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!focusId) focusScrolled.current = null; // Left: the same link scrolls again.
    if (!focusEvent || focusScrolled.current === focusEvent.id || listMode) return;
    focusScrolled.current = focusEvent.id;
    const start = new Date(focusEvent.starts_at);
    const hours = focusEvent.is_all_day ? 0 : Math.max(0, start.getHours() + start.getMinutes() / 60 - 1);
    const timer = setTimeout(() => {
      if (showDayGrid) dayScrollRef.current?.scrollTo({ y: hours * SLOT_HEIGHT, animated: true });
      else if (span === 'week') weekScrollRef.current?.scrollTo({ y: hours * WEEK_SLOT_HEIGHT, animated: true });
    }, FOCUS_SCROLL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focusId, focusEvent, listMode, showDayGrid, span]);

  // List mode: the span's agenda, one group per day that has anything on.
  const spanAgenda = React.useMemo(() => {
    if (!listMode) return [];
    return spanDays.map((day) => ({ day, items: agendaOn(day) })).filter((group) => group.items.length > 0 || span === 'day');
  }, [listMode, spanDays, agendaOn, span]);

  const taskCountFor = React.useCallback(
    (day: Date) => {
      const key = toISODate(day);
      return page.tasks.filter((t) => t.due_date === key).length;
    },
    [page.tasks]
  );
  const toggleTaskDone = (task: HouseholdTask) => {
    setTaskDone(task, !task.done);
  };

  const openAddMenu = () => {
    const at = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate(), new Date().getHours());
    if (chooser.startAt(at)) addButtonRef.current?.measureInWindow((x, y, width, height) => setAddMenuAnchor({ x, y, width, height }));
  };

  // Both menus give the same choices, so each one closes both.
  const choose = (then: () => void) => () => {
    setAddMenuAnchor(null);
    chooser.setOpen(false);
    then();
  };
  const chooseNewEvent = choose(chooser.newEvent);
  const chooseNewTodo = choose(chooser.newTask);
  const chooseNewAppointment = choose(() => {
    setApartmentSearch('');
    setApartmentPickerOpen(true);
  });
  // The Capture sheet's Event cell (/calendar?compose=event).
  useOpenLink('compose', () => {
    if (chooser.startAt(null)) chooser.newEvent();
  });

  const filteredApartments = React.useMemo(() => filterApartments(apartments, apartmentSearch), [apartments, apartmentSearch]);

  // Hearth v2 (Pulse): the lede counts what's on the selected day.
  // Week and Month count everything in the span instead. Memoised: the span
  // count walks every item against every day of the span.
  const spanCount = React.useMemo(
    () =>
      span === 'day'
        ? dayAppointments.length + dayGroupEvents.length + dayCalendarEvents.length
        : appointments.filter((a) => spanDays.some((d) => isSameLocalDay(new Date(a.scheduled_at), d))).length +
          groupEvents.filter((ev) => spanDays.some((d) => getEventsForDay([ev], d).length > 0)).length +
          calendarEvents.filter((ev) => spanDays.some((d) => getEventsForDay([ev], d).length > 0)).length,
    [span, dayAppointments, dayGroupEvents, dayCalendarEvents, appointments, groupEvents, calendarEvents, spanDays]
  );

  if (!page.ready) return <SkeletonPage />;

  if (!group) {
    return <NoGroupScreen />;
  }

  const spanLede = span === 'day' ? heroDayLabel(currentDate) : calendarSpanLede(span, currentDate);

  return (
    <ScreenBackground style={{ paddingTop: insets.top + 16 }}>
      <View className="gap-2 px-4 pb-3">
        <HeroLede value={spanCount} label={spanLede} className="pb-1" />
        <ArriveView className="flex-row items-center justify-between">
          {/* H1: the recessed track owns this row — month + Today live together
              as one control, not competing separate elements. */}
          <View className="flex-row items-center gap-0.5 rounded-lg bg-muted/50 p-1">
            <Pressable
              onPress={() => setDatePickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Choose month"
              hitSlop={4}
              className="flex-row items-center gap-1 rounded-md px-2.5 py-2"
            >
              <Text className="text-sm font-semibold text-foreground">
                {currentDate.toLocaleDateString(displayLocale(), { month: 'long', year: 'numeric' })}
              </Text>
              <ChevronDown size={14} className="text-muted-foreground" />
            </Pressable>
            <Pressable
              onPress={() => setCurrentDate(new Date())}
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
              hitSlop={4}
              className="rounded-md px-2.5 py-2"
            >
              <Text className="text-sm font-medium text-muted-foreground">Today</Text>
            </Pressable>
          </View>
          {/* M1: the tab bar's raised "+" is the real FAB — this header action
              is demoted to ghost so it never competes with it. */}
          <View className="flex-row items-center gap-1">
            <ModuleSettingsButton moduleId="calendar" className="h-9 w-9 border-0 bg-transparent" />
            <View ref={addButtonRef} collapsable={false}>
              <Button variant="ghost" size="icon-sm" accessibilityLabel="Add" onPress={openAddMenu}>
                <Plus size={16} className="text-foreground" />
              </Button>
            </View>
          </View>
        </ArriveView>

        {/* Span on the left, the list toggle on the right (H6: controls
            live with what they control). */}
        <ArriveView className="flex-row items-center gap-2">
          {/* The segmented control stretches to fill its row; boxed in
              flex-1 so the Agenda toggle keeps its place beside it. */}
          <View className="min-w-0 flex-1">
            <SegmentedControl
              options={CALENDAR_SPAN_OPTIONS}
              value={span}
              onChange={(next) => {
                setSpan(next);
              }}
              size="sm"
              accessibilityLabel="Day, week or month"
            />
          </View>
          <Pressable
            onPress={() => {
              haptics.select();
              setListMode((v) => !v);
            }}
            accessibilityRole="switch"
            accessibilityState={{ checked: listMode }}
            accessibilityLabel="Agenda"
            hitSlop={6}
            className={cn(
              'min-h-9 flex-row items-center gap-1.5 rounded-full border px-3',
              listMode ? 'border-primary/40 bg-primary/15' : 'border-border'
            )}
          >
            <LayoutList size={14} className={listMode ? 'text-primary' : 'text-muted-foreground'} />
            <Text className={cn('text-xs font-medium', listMode ? 'text-primary' : 'text-muted-foreground')}>Agenda</Text>
          </Pressable>
        </ArriveView>

        {span === 'day' ? (
          <ArriveView className="flex-row items-center gap-1">
          <Pressable
              onPress={() => shiftWeek(-7)}
              accessibilityRole="button"
              accessibilityLabel="Previous week"
              hitSlop={8}
              className="shrink-0 rounded-lg p-1.5"
            >
              <ChevronLeft size={16} className="text-muted-foreground" />
            </Pressable>
            <GestureDetector gesture={weekPan}>
              <View className="flex-1 flex-row gap-1">
                {weekDays.map((d) => {
                  const selected = isSameLocalDay(d, currentDate);
                  const isToday = isSameLocalDay(d, new Date());
                  // H2: the selected day is the control's state (a soft teal
                  // tint); today is told by a neutral ring, and a day's dot is a
                  // neutral count marker, teal only on the selected day (web's
                  // week strip draws the same).
                  return (
                    <Pressable
                      key={toISODate(d)}
                      onPress={() => {
                        if (!selected) haptics.select();
                        setCurrentDate(d);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${d.toLocaleDateString(displayLocale(), { weekday: 'long', month: 'long', day: 'numeric' })}${isToday ? ', today' : ''}`}
                      className={cn(
                        'min-h-11 flex-1 items-center justify-center gap-0.5 rounded-xl py-1.5',
                        selected ? 'bg-primary/15' : isToday && 'border border-border'
                      )}
                    >
                      <Text className={cn('text-[10px] font-medium', selected ? 'text-primary' : 'text-muted-foreground')}>
                        {WEEKDAY_LABELS[d.getDay()]}
                      </Text>
                      <Text
                        className={cn('text-sm font-semibold', selected ? 'text-primary' : 'text-foreground')}
                        style={{ fontVariant: ['tabular-nums'] }}
                      >
                        {d.getDate()}
                      </Text>
                      <View
                        className={cn(
                          'h-1 w-1 rounded-full',
                          dayHasItems(d) ? (selected ? 'bg-primary' : 'bg-muted-foreground/70') : 'bg-transparent'
                        )}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </GestureDetector>
            <Pressable
              onPress={() => shiftWeek(7)}
              accessibilityRole="button"
              accessibilityLabel="Next week"
              hitSlop={8}
              className="shrink-0 rounded-lg p-1.5"
            >
              <ChevronRight size={16} className="text-muted-foreground" />
            </Pressable>
          </ArriveView>
        ) : (
          <ArriveView className="flex-row items-center justify-between">
            <Pressable
              onPress={() => shiftSpan(-1)}
              accessibilityRole="button"
              accessibilityLabel={span === 'week' ? 'Previous week' : 'Previous month'}
              hitSlop={8}
              className="rounded-lg p-1.5"
            >
              <ChevronLeft size={16} className="text-muted-foreground" />
            </Pressable>
            <Text className="text-sm font-semibold text-foreground">{calendarSpanLabel(span, currentDate)}</Text>
            <Pressable
              onPress={() => shiftSpan(1)}
              accessibilityRole="button"
              accessibilityLabel={span === 'week' ? 'Next week' : 'Next month'}
              hitSlop={8}
              className="rounded-lg p-1.5"
            >
              <ChevronRight size={16} className="text-muted-foreground" />
            </Pressable>
          </ArriveView>
        )}
      </View>

      {listMode ? (
        <GestureDetector gesture={spanPan}>
          <ScrollView keyboardShouldPersistTaps="handled" className="flex-1" contentContainerClassName="gap-4 px-4" contentContainerStyle={{ paddingBottom: 32 }}>
            {spanAgenda.length === 0 ? (
              <Text className="py-12 text-center text-body text-muted-foreground">
                Nothing on {span === 'week' ? 'this week' : 'this month'}.
              </Text>
            ) : (
              spanAgenda.map(({ day, items }) => (
                <View key={toISODate(day)} className="gap-1.5">
                  {span !== 'day' && (
                    <GroupLabel className="mx-1">
                      {isSameLocalDay(day, new Date()) ? 'Today' : calendarSpanLabel('day', day)}
                    </GroupLabel>
                  )}
                  <AgendaList
              legs={legs}
                    items={items}
                    memberProfiles={memberProfiles}
                    onPressAppointment={openAppointment}
                    onPressEvent={openEvent}
                    onPressCalendarEvent={overlay.setSelected}
                    onPressTask={openTask}
              onPressEntry={openEntry}
                    onToggleTaskDone={toggleTaskDone}
                    addPhrase={calendarAddPhrase({ tasks: shows.tasks, viewings: shows.viewings })}
                    onAddSomething={() =>
                      chooser.show(new Date(day.getFullYear(), day.getMonth(), day.getDate(), new Date().getHours()))
                    }
                  />
                </View>
              ))
            )}
          </ScrollView>
        </GestureDetector>
      ) : span === 'week' ? (
        <GestureDetector gesture={spanPan}>
          <ArriveView className="flex-1">
            <WeekView
              days={weekDays}
              selectedDay={currentDate}
              appointments={appointments}
              apartments={apartments}
              durationMinutes={durationMinutes}
              groupEvents={groupEvents}
              calendarEvents={calendarEvents}
              scrollRef={weekScrollRef}
              focusId={focusId}
              onPressDay={(d) => {
                setCurrentDate(d);
                setSpan('day');
              }}
              onPressAppointment={openAppointment}
              onPressEvent={openEvent}
              onPressCalendarEvent={overlay.setSelected}
              onLongPressSlot={chooser.show}
            />
          </ArriveView>
        </GestureDetector>
      ) : span === 'month' ? (
        <ScrollView keyboardShouldPersistTaps="handled" className="flex-1" contentContainerStyle={{ paddingBottom: 32 }}>
          <GestureDetector gesture={spanPan}>
            <ArriveView>
              <MonthView
                month={currentDate}
                selectedDay={currentDate}
                appointments={appointments}
                groupEvents={groupEvents}
                calendarEvents={calendarEvents}
                taskCountFor={taskCountFor}
                onPressDay={setCurrentDate}
              />
            </ArriveView>
          </GestureDetector>
          {/* The picked day's agenda, under the grid. */}
          <View className="gap-1.5 px-4 pt-4">
            <GroupLabel className="mx-1">
              {isSameLocalDay(currentDate, new Date()) ? 'Today' : calendarSpanLabel('day', currentDate)}
            </GroupLabel>
            <AgendaList
                    legs={legs}
              items={agendaItems}
              memberProfiles={memberProfiles}
              onPressAppointment={openAppointment}
              onPressEvent={openEvent}
              onPressCalendarEvent={overlay.setSelected}
              onPressTask={openTask}
              onPressEntry={openEntry}
              onToggleTaskDone={toggleTaskDone}
              addPhrase={calendarAddPhrase({ tasks: shows.tasks, viewings: shows.viewings })}
              onAddSomething={() => chooser.show(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate(), new Date().getHours()))}
            />
          </View>
        </ScrollView>
      ) : (
        <>
          <AllDayBand
            day={currentDate}
            groupEvents={dayGroupEvents}
            calendarEvents={dayCalendarEvents}
            onPressEvent={openEvent}
            onPressCalendarEvent={overlay.setSelected}
          />
          {/* Above the scroll, not inside it: an empty day opens on 8 AM, which
              would scroll a hint at the grid's top out of view. */}
          {dayAppointments.length === 0 && dayGroupEvents.length === 0 && dayCalendarEvents.length === 0 && (
            <Text className="px-4 pb-2 pt-1 text-xs text-muted-foreground">Nothing scheduled. Hold a slot to add.</Text>
          )}
          <ScrollView keyboardShouldPersistTaps="handled" ref={dayScrollRef} className="flex-1" contentContainerStyle={{ paddingBottom: 16 }}>
            <ArriveView>
            <DayGrid
              day={currentDate}
              appointments={dayAppointments}
              apartments={apartments}
              durationMinutes={durationMinutes}
              groupEvents={dayGroupEvents}
              calendarEvents={dayCalendarEvents}
              onPressAppointment={openAppointment}
              onPressEvent={openEvent}
              onPressCalendarEvent={overlay.setSelected}
              onLongPressSlot={chooser.show}
              focusId={focusId}
            />
            </ArriveView>
          </ScrollView>
        </>
      )}

      <MonthDatePicker
        open={datePickerOpen}
        initialDate={currentDate}
        hasItems={dayHasItems}
        onClose={() => setDatePickerOpen(false)}
        onSelect={(d) => {
          setCurrentDate(d);
          setDatePickerOpen(false);
        }}
        onToday={() => {
          setCurrentDate(new Date());
          setDatePickerOpen(false);
        }}
      />

      <ActionMenu
        anchor={addMenuAnchor}
        onClose={() => setAddMenuAnchor(null)}
        items={[
          { key: 'event', label: 'Event', Icon: CalendarDays, onPress: chooseNewEvent },
          // Modules: calendar.viewings / calendar.tasks (module-features.ts).
          ...(shows.viewings ? [{ key: 'viewing', label: 'Apartment viewing', Icon: Building2, onPress: chooseNewAppointment }] : []),
          ...(shows.tasks ? [{ key: 'todo', label: 'To-do', Icon: ListPlus, onPress: chooseNewTodo }] : []),
        ]}
      />

      <BottomSheet open={chooser.open} onOpenChange={chooser.setOpen}>
        <View className="gap-2 px-4 pb-2 pt-1">
          <Text className="font-heading text-title font-medium text-foreground">New…</Text>
          <Button variant="outline" onPress={chooseNewEvent}>
            Event
          </Button>
          {/* Modules: calendar.viewings / calendar.tasks (module-features.ts). */}
          {shows.viewings && (
            <Button variant="outline" onPress={chooseNewAppointment}>
              Apartment viewing
            </Button>
          )}
          {shows.tasks && (
            <Button variant="outline" onPress={chooseNewTodo}>
              To-do
            </Button>
          )}
        </View>
      </BottomSheet>

      {/* These four always render, and only `open` toggles, so a closing sheet
          plays its way out (HOUP-191). useSheetValue keeps what each shows, and
          its save, until it has left. */}
      <EventModal
        key={`event-${eventSheet.key}`}
        open={eventSheet.open}
        event={eventSheet.event}
        groupId={group.id}
        defaultDate={eventSheet.date}
        defaultTime={eventSheet.time}
        onClose={eventSheet.close}
        showBudget={shows.budget}
        costCents={eventSheet.costCents}
        onSave={eventSheet.save}
        onDelete={eventSheet.remove}
      />

      {/* Modules: adding a to-do from the calendar needs calendar and household (module-features.ts). */}
      {shows.tasks && (
        <HouseholdTaskModal
          key={`task-${taskSheet.key}`}
          open={taskSheet.open}
          task={taskSheet.task}
          groupId={group.id}
          currentUserId={currentUserId}
          groupMembers={groupMembers}
          memberProfiles={memberProfiles}
          initialDueDate={taskSheet.date}
          initialDueTime={taskSheet.time}
          onClose={taskSheet.close}
          onSave={taskSheet.save}
          onDelete={taskSheet.remove}
        />
      )}

      {/* Modules: viewings and booking one need calendar and search (module-features.ts). */}
      {shows.viewings && (
        <>
          <AppointmentModal
            key={`viewing-${viewingSheet.key}`}
            open={viewingSheet.open}
            appointment={viewingSheet.value ?? undefined}
            apartmentId={viewingSheet.value?.apartment_id ?? ''}
            onClose={() => viewingSheet.hide()}
            onWrite={viewingSheet.save}
          />

          <AppointmentModal
            key={`booking-${bookingSheet.key}`}
            open={bookingSheet.open}
            apartmentId={bookingSheet.value?.apartmentId ?? ''}
            initialScheduledAt={bookingSheet.value?.at ?? undefined}
            onClose={() => bookingSheet.hide()}
            onWrite={bookingSheet.save}
          />

          <BottomSheet open={apartmentPickerOpen} onOpenChange={setApartmentPickerOpen}>
            <View className="gap-3 px-4 pb-2 pt-1">
              <Text className="font-heading text-title font-medium text-foreground">Select apartment</Text>
              <Input value={apartmentSearch} onChangeText={setApartmentSearch} placeholder="Search by address…" autoFocus />
              <ScrollView keyboardShouldPersistTaps="handled" className="max-h-72">
                <View className="gap-1">
                  {filteredApartments.slice(0, 20).map((apt) => (
                    <Pressable
                      key={apt.id}
                      onPress={() => { bookingSheet.show({ apartmentId: apt.id, at: chooser.at }); setApartmentPickerOpen(false); setApartmentSearch(''); }}
                      className="rounded-md px-3 py-2 active:bg-muted"
                    >
                      <Text className="text-sm font-medium text-foreground">
                        {apt.address}
                        {apt.suburb ? <Text className="text-muted-foreground"> ({apt.suburb})</Text> : null}
                      </Text>
                    </Pressable>
                  ))}
                  {filteredApartments.length === 0 && (
                    <Text className="px-3 py-2 text-sm text-muted-foreground">No apartments match.</Text>
                  )}
                </View>
              </ScrollView>
            </View>
          </BottomSheet>
        </>
      )}

      <CalendarEventSheet
        event={overlay.selected}
        onClose={() => overlay.setSelected(null)}
        memberProfiles={memberProfiles}
        apartments={apartments}
        busy={overlay.busy}
        onShareToggle={overlay.toggleShare}
        onDismiss={overlay.dismiss}
        // Modules: import as a to-do or a viewing only when the calendar shows them (module-features.ts).
        onImportAsTask={shows.tasks ? overlay.importAsTask : undefined}
        onImportAsAppointment={shows.viewings ? overlay.importAsAppointment : undefined}
      />
    </ScreenBackground>
  );
}
