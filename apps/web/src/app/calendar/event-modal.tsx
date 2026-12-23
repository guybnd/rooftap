'use client';

// FLUX-249: add or edit a household event. The logic is core's (useEventForm):
// this file draws the fields and reads a ticket file the browser chose.

import { useMemo, useRef } from 'react';
import { Link2, Loader2, Ticket } from "@/components/ui/icons";
import { createClient } from '@/lib/supabase/client';
import {
  fileUploadInput,
  signedUrlForDocument,
} from '@/lib/documents';
import { LinkedFileList } from '@/components/documents/linked-file-list';
import { DatePicker } from '@/components/date-picker';
import { DragNumberField } from '@/components/ui/drag-number-field';
import { TimePicker } from '@/components/time-picker';
import { ItemFormSheet, FormSection, FieldRow } from '@/components/ui/item-form-sheet';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { AnyoneFace, PeoplePicker } from '@/components/ui/item-sheet';
import { Avatar } from '../setup/assignee-picker';
import {
  EVENT_CATEGORY_PICKER_OPTIONS,
  EVENT_DURATION_OPTIONS,
  EVENT_REMINDER_OPTIONS,
  MAX_EVENT_REMINDER_DAYS,
  personFirstName,
  reminderDayLabel,
  mapsSearchUrl,
  TRAVEL_MODE_OPTIONS,
  EVENT_TICKETS_FOLDER_NAME,
  currencySymbol,
  type TravelMode,
  type PersonOption,
  memberLabel,
  useEventForm,
} from '@homeup/core';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { eventLookups } from '@/lib/event-lookups';
import { eventReader, readTicketFile } from '@/lib/event-parse';
import { useDataCache } from '@/lib/data-cache';
import type { Document, EventCategory, GroupEvent, ParsedEventDetails } from '@homeup/core';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet header wears the section's identity tile.
const CALENDAR_SECTION = { id: 'calendar', Icon: sectionIconFor('calendar') };

interface EventModalProps {
  isOpen: boolean;
  event?: GroupEvent;
  groupId: string;
  /** Pre-fill the start date for new events, YYYY-MM-DD (ignored when `event` is provided). */
  defaultDate?: string;
  /** Pre-fill the start time for new events, HH:MM (ignored when `event` is provided). */
  defaultTime?: string;
  onClose: () => void;
  /** Show the Cost row (calendar.budget: Calendar and Costs both on). */
  showBudget?: boolean;
  /** The event's Budget line amount in cents, when it has one. */
  costCents?: number | null;
  /** `costCents` is the cost on the form (null = none); the page keeps the Budget line in step. */
  onSave: (event: GroupEvent, costCents: number | null | undefined) => void;
  onDelete?: (eventId: string) => void;
  /** A new event made from a document (Documents' "Add to calendar"): what was read from it. */
  initialDetails?: ParsedEventDetails | null;
  /** Documents to link once a new event saves. */
  initialTickets?: Document[];
}

export function EventModal({
  isOpen,
  event,
  groupId,
  defaultDate,
  defaultTime,
  showBudget = false,
  costCents = null,
  onClose,
  onSave,
  onDelete,
  initialDetails = null,
  initialTickets,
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
    open: isOpen,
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
    getClient: createClient,
    onSave,
    onClose,
  });
  const people = useMemo<PersonOption[]>(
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

  const ticketInputRef = useRef<HTMLInputElement>(null);
  const chipClass = (active: boolean) =>
    cn(
      'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
      active ? 'border-primary/40 bg-primary/15 text-primary' : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted'
    );
  const openTicket = async (doc: Document) => {
    const url = await signedUrlForDocument(createClient(), doc);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <ItemFormSheet
      section={CALENDAR_SECTION}
      isOpen={isOpen}
      onClose={onClose}
      title={event ? 'Edit event' : 'New event'}
      previewContent={
        <>
          {/* E1: the header states the item (native does the same). */}
          <span className="min-w-0 flex-1 truncate font-heading text-base font-semibold text-foreground">
            {form.title.trim() || (event ? 'Edit event' : 'New event')}
          </span>
          <SearchablePicker
            options={EVENT_CATEGORY_PICKER_OPTIONS}
            value={form.category}
            onChange={(category) => set({ category: category as EventCategory })}
            placeholder="General"
            searchPlaceholder="Search categories…"
            ariaLabel="Category"
            className="w-32 shrink-0"
          />
        </>
      }
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={
        event && onDelete
          ? () => {
              onDelete(event.id);
              onClose();
            }
          : undefined
      }
      deleteConfirmTitle={event ? `Delete "${event.title}"?` : undefined}
    >
      <FormSection>
        <FieldRow label="Fill from a link or ticket" htmlFor="event-link" hint="Paste the event page, or add a ticket photo, PDF or calendar file.">
          <div className="flex gap-1.5">
            <Input
              id="event-link"
              type="url"
              inputMode="url"
              value={form.link}
              onChange={(e) => set({ link: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void fillFromLink();
                }
              }}
              placeholder="https://"
              className="min-w-0 flex-1"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!!filling || !form.link.trim()}
              onClick={() => void fillFromLink()}
            >
              {filling === 'link' ? <Loader2 className="animate-spin" /> : <Link2 />}
              Fill
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!!filling}
              onClick={() => ticketInputRef.current?.click()}
            >
              {filling === 'ticket' ? <Loader2 className="animate-spin" /> : <Ticket />}
              Ticket
            </Button>
            <input
              ref={ticketInputRef}
              type="file"
              accept="image/*,application/pdf,text/calendar,.ics"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void fillFromTicket(() => readTicketFile(file));
              }}
            />
          </div>
        </FieldRow>

        <FieldRow label="Title" htmlFor="event-title" required>
          <Input
            id="event-title"
            autoFocus
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="e.g., Night market with friends"
          />
        </FieldRow>

        <FieldRow label="Visibility">
          <SegmentedControl
            options={[
              { value: 'shared', label: 'Shared' },
              { value: 'private', label: 'Private' },
            ]}
            value={form.private ? 'private' : 'shared'}
            onChange={(v) => set({ private: v === 'private' })}
            ariaLabel="Visibility"
          />
        </FieldRow>

        {showWho && (
          <FieldRow label="Who">
            <PeoplePicker
              people={people}
              selected={form.assignees}
              onChange={pickPerson}
            />
          </FieldRow>
        )}

        <FieldRow label="Starts" required>
          {/* The calendar takes the row's width; the time drums sit under it. */}
          <div className="flex flex-col items-center gap-3 py-2">
            <DatePicker
              className="w-full max-w-sm"
              value={form.start_date}
              onChange={(v) => setStart(v, startTime)}
            />
            {!form.is_all_day && (
              <TimePicker
                value={form.start_time}
                onChange={(v) => setStart(startDate, v)}
              />
            )}
          </div>
        </FieldRow>

        <FieldRow label="Duration" hint={endText}>
          <div className="flex flex-wrap gap-1.5">
            {EVENT_DURATION_OPTIONS.map((option) => {
              const active = duration === option.minutes;
              return (
                <button key={option.minutes} type="button" aria-pressed={active} onClick={() => pickDuration(option.minutes)} className={chipClass(active)}>
                  {option.label}
                </button>
              );
            })}
            <button type="button" aria-pressed={form.is_all_day} onClick={() => pickDuration('all-day')} className={chipClass(form.is_all_day)}>
              All day
            </button>
            <button type="button" aria-pressed={customEnd} onClick={toggleCustomEnd} className={chipClass(customEnd)}>
              Custom
            </button>
          </div>
          {customEnd && (
            <div className="mt-2 flex flex-col items-center gap-3 py-2">
              <DatePicker className="w-full max-w-sm" value={form.end_date} onChange={(v) => set({ end_date: v })} />
              <TimePicker value={form.end_time || '10:00'} onChange={(v) => set({ end_time: v })} />
            </div>
          )}
        </FieldRow>
      </FormSection>

      <FormSection title="Details">
        <FieldRow label="Reminders" hint={form.reminder_days.length === 0 ? 'No reminders for this event.' : undefined}>
          <div className="flex flex-wrap gap-1.5">
            {EVENT_REMINDER_OPTIONS.map((option) => {
              const active = form.reminder_days.includes(option.days);
              return (
                <button
                  key={option.days}
                  type="button"
                  role="checkbox"
                  aria-checked={active}
                  onClick={() => toggleReminder(option.days)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'border-primary/40 bg-primary/15 text-primary'
                      : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted'
                  )}
                >
                  {option.label}
                </button>
              );
            })}
            {otherReminders.map((day) => (
              <button
                key={day}
                type="button"
                role="checkbox"
                aria-checked
                title="Turn this reminder off"
                onClick={() => toggleReminder(day)}
                className={chipClass(true)}
              >
                {reminderDayLabel(day)}
              </button>
            ))}
            <button type="button" aria-expanded={form.reminderOpen} onClick={() => set({ reminderOpen: !form.reminderOpen })} className={chipClass(form.reminderOpen)}>
              Custom
            </button>
          </div>
          {form.reminderOpen && (
            <div className="mt-2 flex items-center gap-2">
              <Input
                className="w-20"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_EVENT_REMINDER_DAYS}
                value={form.reminderText}
                onChange={(e) => set({ reminderText: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addReminder();
                  }
                }}
                placeholder="5"
                aria-label="Days before"
                autoFocus
              />
              <span className="flex-1 text-sm text-muted-foreground">days before</span>
              <Button type="button" size="sm" disabled={!canAddReminder} onClick={addReminder}>
                Add
              </Button>
            </div>
          )}
          {reminderWrong && (
            <p className="mt-1 text-xs text-destructive">Use a whole number from 1 to {MAX_EVENT_REMINDER_DAYS}.</p>
          )}
        </FieldRow>

        <FieldRow
          label="Location"
          hint={forecastHint}
          action={
            form.location.trim() ? (
              <a
                href={mapsSearchUrl(form.location)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-primary hover:underline"
              >
                Open in Maps
              </a>
            ) : undefined
          }
        >
          <Input
            value={form.location}
            onChange={(e) => set({ location: e.target.value })}
            placeholder="e.g., Queen Victoria Market"
          />
        </FieldRow>

        {!form.is_all_day && (
          <FieldRow
            label="Getting there"
            hint={travelHint}
          >
            <SegmentedControl
              options={TRAVEL_MODE_OPTIONS}
              value={form.travel_mode ?? 'off'}
              onChange={(v) => set({ travel_mode: v === 'off' ? null : (v as TravelMode) })}
            />
          </FieldRow>
        )}

        {showBudget && (
          <FieldRow
            label="Cost"
            hint={costHint}
          >
            <DragNumberField
              value={form.cost}
              onChange={(cost) => set({ cost })}
              step={1}
              min={0}
              precision={2}
              prefix={currencySymbol()}
              placeholder="0.00"
              ariaLabel="Cost"
            />
          </FieldRow>
        )}

        <FieldRow label="Notes">
          <textarea
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 placeholder:text-muted-foreground"
            placeholder="Any additional details…"
            rows={3}
          />
        </FieldRow>
      </FormSection>

      {showDocuments && (
        <FormSection title="Tickets">
          <LinkedFileList
            files={tickets.shown}
            busy={tickets.busy}
            onOpen={(doc) => void openTicket(doc)}
            onRemove={(doc) => void tickets.remove(doc.id)}
            removeLabel="Remove from this event"
            candidates={tickets.candidates}
            onPick={(id) => void tickets.pick(id)}
            onUpload={(file) => void tickets.add(fileUploadInput(file))}
            note={`New files are kept in ${EVENT_TICKETS_FOLDER_NAME} in Documents.`}
          />
        </FormSection>
      )}
    </ItemFormSheet>
  );
}
