// Add or edit a household event. The logic is core's (useEventForm): this file
// draws the fields. A scanned ticket and any file added here are kept in
// Documents' "Event tickets" folder (event-tickets.tsx).
import * as React from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Link2, Ticket } from '@homeup/ui/src/icons';
import {
  AnyoneFace,
  Avatar,
  Text,
  Button,
  DatePicker,
  DragNumberField,
  FieldRow,
  ItemFormSheet,
  Input,
  PeoplePicker,
  SegmentedControl,
  TimePicker,
  haptics,
  memberLabel,
  type PersonOption,
  withSheetPresence,
} from '@homeup/ui';
import {
  EVENT_CATEGORY_META,
  EVENT_REMINDER_OPTIONS,
  personFirstName,
  reminderDayLabel,
  MAX_EVENT_REMINDER_DAYS,
  mapsSearchUrl,
  EVENT_DURATION_OPTIONS,
  TRAVEL_MODE_OPTIONS,
  currencySymbol,
  type EventCategory,
  type GroupEvent,
  type Document,
  type ParsedEventDetails,
  useEventForm,
} from '@homeup/core';
import { eventLookups } from './event-lookups';
import { eventReader, pickAndReadTicket } from './event-parse-api';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { EventTickets } from './event-tickets';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet header wears the section's identity tile.
const CALENDAR_SECTION = { id: 'calendar', Icon: sectionIconFor('calendar') };

const CATEGORY_OPTIONS = (Object.keys(EVENT_CATEGORY_META) as EventCategory[]).map((value) => ({
  value,
  label: EVENT_CATEGORY_META[value].label,
}));

interface EventModalProps {
  open: boolean;
  event?: GroupEvent;
  groupId: string;
  /** Pre-fill the start date for a new event, YYYY-MM-DD (ignored when `event` is provided). */
  defaultDate?: string;
  /** Pre-fill the start time for a new event, HH:MM (ignored when `event` is provided). */
  defaultTime?: string;
  onClose: () => void;
  /** Show the Cost row (calendar.budget: Calendar and Costs both on). */
  showBudget?: boolean;
  /** The event's Budget line amount in cents, when it has one. */
  costCents?: number | null;
  /** `costCents` is the cost on the form (null = none); the screen keeps the Budget line in step. */
  onSave: (event: GroupEvent, costCents: number | null | undefined) => void;
  onDelete?: (eventId: string) => void;
  /** A new event made from a document (Documents' "Add to calendar"): what was read from it, applied on open. */
  initialDetails?: ParsedEventDetails | null;
  /** Documents to link once a new event saves. */
  initialTickets?: Document[];
}

function EventSheet({
  open,
  event,
  groupId,
  initialDetails = null,
  initialTickets,
  defaultDate,
  defaultTime,
  showBudget = false,
  costCents = null,
  onClose,
  onSave,
  onDelete,
}: EventModalProps) {
  const { group, userSettings, groupMembers, memberProfiles } = useDataCache();
  const {
    form,
    set,
    filling,
    fillFromLink,
    fillFromTicket,
    showWho,
    pickPerson,
    startDate,
    startTime,
    setStart,
    duration,
    customEnd,
    pickDuration,
    toggleCustomEnd,
    endText,
    toggleReminder,
    otherReminders,
    canAddReminder,
    reminderWrong,
    addReminder,
    forecastHint,
    travelHint,
    costHint,
    showDocuments,
    tickets,
    canSubmit,
    submit,
  } = useEventForm({
    open,
    event,
    groupId,
    household: group,
    userSettings,
    memberCount: groupMembers.length,
    defaultDate,
    defaultTime,
    showBudget,
    costCents,
    details: initialDetails,
    tickets: initialTickets,
    lookups: eventLookups,
    reader: eventReader,
    getClient: getCurrentSupabaseClient,
    onSave,
    onClose,
  });
  const people = React.useMemo<PersonOption[]>(
    () => [
      { id: '', name: 'Everyone', face: <AnyoneFace /> },
      ...groupMembers.map((m) => ({
        id: m.user_id,
        name: personFirstName(memberLabel(m.user_id, memberProfiles)),
        face: <Avatar userId={m.user_id} profiles={memberProfiles} size={34} />,
      })),
    ],
    [groupMembers, memberProfiles]
  );

  const addDay = () => {
    if (addReminder()) haptics.tick();
  };

  const requestDelete = () => {
    if (!event || !onDelete) return;
    onDelete(event.id);
    onClose();
  };

  return (
    <ItemFormSheet
      section={CALENDAR_SECTION}
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title={event ? 'Edit event' : 'New event'}
      previewContent={
        <>
          <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-medium text-foreground">
            {form.title.trim() || (event ? 'Edit event' : 'New event')}
          </Text>
          <Text className="shrink-0 text-xs font-medium text-muted-foreground">{EVENT_CATEGORY_META[form.category].label}</Text>
        </>
      }
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={event && onDelete ? requestDelete : undefined}
      deleteConfirmTitle={event ? `Delete "${event.title}"?` : undefined}
      deleteConfirmMessage="This can't be undone."
    >
      <FieldRow label="Fill from a link or ticket" hint="Paste the event page, or add a ticket photo, PDF or calendar file.">
        <View className="flex-row gap-1.5">
          <Input
            value={form.link}
            onChangeText={(link) => set({ link })}
            placeholder="https://"
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={() => void fillFromLink()}
            className="min-w-0 flex-1"
          />
          <Button variant="outline" size="sm" disabled={!!filling || !form.link.trim()} onPress={() => void fillFromLink()}>
            {filling === 'link' ? <ActivityIndicator size="small" className="mr-1" /> : <Link2 size={14} className="mr-1 text-foreground" />}
            Fill
          </Button>
          <Button variant="outline" size="sm" disabled={!!filling} onPress={() => void fillFromTicket(pickAndReadTicket)}>
            {filling === 'ticket' ? <ActivityIndicator size="small" className="mr-1" /> : <Ticket size={14} className="mr-1 text-foreground" />}
            Ticket
          </Button>
        </View>
      </FieldRow>

      <FieldRow label="Title">
        <Input value={form.title} onChangeText={(title) => set({ title })} placeholder="e.g., Night market with friends" autoFocus />
      </FieldRow>

      <FieldRow label="Category">
        <SegmentedControl options={CATEGORY_OPTIONS} value={form.category} onChange={(category) => set({ category })} wrap size="sm" />
      </FieldRow>

      <FieldRow label="Visibility">
        <SegmentedControl
          options={[
            { value: 'shared', label: 'Shared' },
            { value: 'private', label: 'Private' },
          ]}
          value={form.private ? 'private' : 'shared'}
          onChange={(v) => set({ private: v === 'private' })}
        />
      </FieldRow>

      {showWho && (
        <FieldRow label="Who">
          <PeoplePicker people={people} selected={form.assignees} onChange={pickPerson} />
        </FieldRow>
      )}

      <FieldRow label="Starts">
        {/* The calendar takes the card's width; the time drums sit under it. */}
        <View className="items-center gap-3 rounded-lg bg-muted/30 px-2 py-2">
          <DatePicker className="w-full" value={form.start_date} onChange={(d) => setStart(d, startTime)} />
          {!form.is_all_day && (
            <TimePicker value={form.start_time} onChange={(t) => setStart(startDate, t)} />
          )}
        </View>
      </FieldRow>

      <FieldRow label="Duration" hint={endText}>
        <View className="gap-1.5">
          <View className="flex-row flex-wrap gap-1.5">
            {EVENT_DURATION_OPTIONS.map((option) => (
              <Button
                key={option.minutes}
                variant={duration === option.minutes ? 'default' : 'outline'}
                size="xs"
                onPress={() => pickDuration(option.minutes)}
              >
                {option.label}
              </Button>
            ))}
            <Button variant={form.is_all_day ? 'default' : 'outline'} size="xs" onPress={() => pickDuration('all-day')}>
              All day
            </Button>
            <Button variant={customEnd ? 'default' : 'outline'} size="xs" onPress={toggleCustomEnd}>
              Custom
            </Button>
          </View>
          {customEnd && (
            <View className="items-center gap-3 rounded-lg bg-muted/30 px-2 py-2">
              <DatePicker className="w-full" value={form.end_date} onChange={(v) => set({ end_date: v })} />
              <TimePicker value={form.end_time || '10:00'} onChange={(v) => set({ end_time: v })} />
            </View>
          )}
        </View>
      </FieldRow>

      <FieldRow label="Reminders" hint={form.reminder_days.length === 0 ? 'No reminders for this event.' : undefined}>
        <View className="flex-row flex-wrap gap-1.5">
          {EVENT_REMINDER_OPTIONS.map((option) => (
            <Button
              key={option.days}
              variant={form.reminder_days.includes(option.days) ? 'default' : 'outline'}
              size="xs"
              accessibilityRole="checkbox"
              accessibilityState={{ checked: form.reminder_days.includes(option.days) }}
              onPress={() => {
                haptics.tick();
                toggleReminder(option.days);
              }}
            >
              {option.label}
            </Button>
          ))}
          {otherReminders.map((day) => (
            <Button
              key={day}
              variant="default"
              size="xs"
              accessibilityRole="checkbox"
              accessibilityState={{ checked: true }}
              accessibilityHint="Turns this reminder off"
              onPress={() => {
                haptics.tick();
                toggleReminder(day);
              }}
            >
              {reminderDayLabel(day)}
            </Button>
          ))}
          <Button
            variant={form.reminderOpen ? 'default' : 'outline'}
            size="xs"
            accessibilityState={{ expanded: form.reminderOpen }}
            onPress={() => {
              haptics.tick();
              set({ reminderOpen: !form.reminderOpen });
            }}
          >
            Custom
          </Button>
        </View>
        {form.reminderOpen && (
          <View className="mt-2 flex-row items-center gap-2">
            <Input
              className="w-20"
              keyboardType="number-pad"
              value={form.reminderText}
              onChangeText={(reminderText) => set({ reminderText })}
              onSubmitEditing={addDay}
              placeholder="5"
              accessibilityLabel="Days before"
              autoFocus
            />
            <Text className="flex-1 text-sm text-muted-foreground">days before</Text>
            <Button size="sm" disabled={!canAddReminder} onPress={addDay}>
              Add
            </Button>
          </View>
        )}
        {reminderWrong && (
          <Text className="mt-1 text-xs text-destructive">Use a whole number from 1 to {MAX_EVENT_REMINDER_DAYS}.</Text>
        )}
      </FieldRow>

      <FieldRow
        label="Location"
        hint={forecastHint}
        action={
          !!form.location.trim() && (
            <Button variant="ghost" size="xs" onPress={() => void Linking.openURL(mapsSearchUrl(form.location))}>
              Open in Maps
            </Button>
          )
        }
      >
        <Input value={form.location} onChangeText={(location) => set({ location })} placeholder="e.g., Queen Victoria Market" />
      </FieldRow>

      {!form.is_all_day && (
        <FieldRow
          label="Getting there"
          hint={travelHint}
        >
          <SegmentedControl
            options={TRAVEL_MODE_OPTIONS}
            value={form.travel_mode ?? 'off'}
            onChange={(v) => set({ travel_mode: v === 'off' ? null : v })}
          />
        </FieldRow>
      )}

      {showBudget && (
        <FieldRow label="Cost" hint={costHint}>
          <DragNumberField
            value={form.cost}
            onChange={(cost) => set({ cost })}
            step={1}
            min={0}
            precision={2}
            prefix={currencySymbol()}
            placeholder="0.00"
            accessibilityLabel="Cost"
          />
        </FieldRow>
      )}

      <FieldRow label="Notes">
        <Input
          value={form.notes}
          onChangeText={(notes) => set({ notes })}
          placeholder="Any additional details…"
          multiline
          numberOfLines={3}
          className="h-20 py-2"
          textAlignVertical="top"
        />
      </FieldRow>

      {showDocuments && (
        <EventTickets tickets={tickets} />
      )}
    </ItemFormSheet>
  );
}

/** Renders nothing while closed (ui SheetPresence), so its owner's renders skip it. */
export const EventModal = withSheetPresence(EventSheet);
