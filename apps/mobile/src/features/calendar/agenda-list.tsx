// HOUP-87: the calendar's Agenda view for one day — a flat, time-sorted list
// merging appointments, group events, Google Calendar overlay events
// (HOUP-100), and due to-dos, from core's calendarAgenda like web's calendar
// page.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Building2, Check, CalendarDays, Navigation } from '@homeup/ui/src/icons';
import { Text, Button, LeadingTile, ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle } from '@homeup/ui';
import {
  calendarAgendaLine,
  legText,
  type CalendarAgendaItem,
  type CalendarEntry,
  type Appointment,
  type GoogleCalendarEventWithAttribution,
  type GroupEvent,
  type HouseholdTask,
  type EventLeg,
  type MemberProfiles,
} from '@homeup/core';
import { sectionIconFor } from '@/lib/section-icons';
import { useEventForecast } from './use-event-forecast';
import { useLegTravel } from './use-event-travel';
import { ModuleRowTrailing } from '@/components/module-row-parts';

// The day's items come from core's calendarAgenda (calendar-view.ts), shared with web.
export type AgendaItem = CalendarAgendaItem;

interface AgendaListProps {
  items: AgendaItem[];
  onPressAppointment: (appointment: Appointment) => void;
  onPressEvent: (event: GroupEvent) => void;
  onPressCalendarEvent?: (event: GoogleCalendarEventWithAttribution) => void;
  onPressTask: (task: HouseholdTask) => void;
  /** Another module's entry (the calendar slot) opens its module's screen. */
  onPressEntry?: (entry: CalendarEntry) => void;
  onToggleTaskDone: (task: HouseholdTask) => void;
  /** Launches the same "New…" chooser a long-press opens (Hearth E-series). */
  onAddSomething?: () => void;
  /** What the empty state offers to add, e.g. "an event or to-do" (calendarAddPhrase, module-gated). */
  addPhrase?: string;
  /** Names who shared a Google event ("Shared by Maya"). */
  memberProfiles?: MemberProfiles;
  /** Travel between back-to-back events (core eventTravelLegs); each shows on the later event's row. */
  legs?: EventLeg[];
}

/** The row's meta line: its time (mono only for a clock time, T3, never for
    "All day") and, when there is one, a subtitle. Mirrors web's agenda row. */
function AgendaMeta({ timed, timeLabel, subtitle, warn }: { timed: boolean; timeLabel: string; subtitle: string | null; warn: boolean }) {
  return (
    <ListItemMeta className="flex-nowrap">
      <Text
        className={`text-caption text-muted-foreground ${timed ? 'font-mono' : ''}`}
        style={timed ? { fontVariant: ['tabular-nums'] } : undefined}
      >
        {timeLabel}
      </Text>
      {subtitle ? (
        <Text numberOfLines={1} className={`text-caption ${warn ? 'text-warning' : 'text-muted-foreground'}`}>
          {subtitle}
        </Text>
      ) : null}
    </ListItemMeta>
  );
}

/** The trip from the event before, under an event's meta line, warning-toned when it won't fit the gap. */
function LegLine({ leg }: { leg: EventLeg }) {
  const minutes = useLegTravel(leg);
  if (typeof minutes !== 'number') return null;
  const { text, tight } = legText(leg, minutes);
  return (
    <View className="mt-0.5 flex-row items-center gap-1">
      <Navigation size={11} className={tight ? 'text-warning' : 'text-muted-foreground'} />
      <Text numberOfLines={1} className={`flex-1 text-caption ${tight ? 'text-warning' : 'text-muted-foreground'}`}>
        {text}
      </Text>
    </View>
  );
}

/** An event row's meta line: its place, then the forecast once it's within range. */
function EventAgendaMeta({ event, subtitle, ...meta }: React.ComponentProps<typeof AgendaMeta> & { event: GroupEvent }) {
  const forecast = useEventForecast(event);
  return <AgendaMeta {...meta} subtitle={forecast ? `${subtitle} · ${forecast}` : subtitle} />;
}

const NO_PROFILES: MemberProfiles = {};

export function AgendaList({
  items,
  onPressAppointment,
  onPressEvent,
  onPressCalendarEvent,
  onPressTask,
  onPressEntry,
  onToggleTaskDone,
  onAddSomething,
  addPhrase = 'an appointment, event, or to-do',
  memberProfiles = NO_PROFILES,
  legs,
}: AgendaListProps) {
  if (items.length === 0) {
    return (
      <View className="items-center gap-4 py-12 px-6">
        <View className="rounded-2xl bg-primary/10 p-5">
          <CalendarDays size={28} className="text-primary" />
        </View>
        <View className="items-center gap-1">
          <Text className="text-title font-semibold text-foreground">Nothing scheduled</Text>
          <Text className="text-center text-body text-muted-foreground">
            Long-press a time in Day view, or add {addPhrase}.
          </Text>
        </View>
        {onAddSomething && (
          <Button onPress={onAddSomething}>
            Add something
          </Button>
        )}
      </View>
    );
  }

  // Hearth v2 (§6 feed row): every row leads with its owner section's tile (a
  // viewing wears Home search's, everything else the calendar's), except a
  // to-do, which leads with its checkbox. The time moves into the meta line.
  const legOf = (item: AgendaItem) => (item.kind === 'event' ? legs?.find((l) => l.toId === item.event.id) : undefined);
  const open = (item: AgendaItem) => {
    if (item.kind === 'appointment') onPressAppointment(item.appointment);
    else if (item.kind === 'event') onPressEvent(item.event);
    else if (item.kind === 'calendarEvent') onPressCalendarEvent?.(item.calendarEvent);
    else if (item.kind === 'entry') onPressEntry?.(item.entry);
    else onPressTask(item.task);
  };

  return (
    <ListGroup>
      {items.map((item) => {
        const line = calendarAgendaLine(item, memberProfiles);
        const meta = { timed: item.sortMinutes >= 0, timeLabel: item.timeLabel, subtitle: line.subtitle, warn: line.warn };
        const leg = legOf(item);
        const struck = line.off || (item.kind === 'task' && item.task.done);
        return (
          <ListItem key={item.key} onPress={() => open(item)}>
            <ListItemLeading>
              {item.kind === 'task' ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onToggleTaskDone(item.task);
                  }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.task.done }}
                  accessibilityLabel={item.task.done ? 'Mark as not done' : 'Mark as done'}
                  hitSlop={14}
                  className={`h-4 w-4 items-center justify-center rounded-full ${item.task.done ? 'bg-success' : 'border border-border'}`}
                >
                  {item.task.done && <Check size={10} className="text-success-foreground" />}
                </Pressable>
              ) : (
                <LeadingTile sectionId={line.sectionId ?? 'calendar'} Icon={item.kind === 'appointment' ? Building2 : sectionIconFor(line.sectionId ?? 'calendar')} size="md" />
              )}
            </ListItemLeading>
            <ListItemContent>
              <ListItemTitle className={struck ? 'text-muted-foreground line-through' : undefined}>{line.title}</ListItemTitle>
              {item.kind === 'event' ? <EventAgendaMeta event={item.event} {...meta} /> : <AgendaMeta {...meta} />}
              {leg && <LegLine leg={leg} />}
            </ListItemContent>
            {item.kind === 'entry' && <ModuleRowTrailing moduleId={item.entry.moduleId} detail={item.entry.detail} />}
          </ListItem>
        );
      })}
    </ListGroup>
  );
}
