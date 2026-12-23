// The add and edit sheet for a viewing, on the shared ItemFormSheet. Its
// fields and what it writes are core useViewingForm, the same as the web's
// AppointmentModal and booking dialog. The caller decides when the write runs
// (useSheetValue `save`, once the sheet has left). The web's .ics export is
// not here: the phone app has no file sharing dependency yet.
import * as React from 'react';
import { View } from 'react-native';
import { Text, DatePicker, FieldRow, ItemFormSheet, Input, SegmentedControl, TimePicker } from '@homeup/ui';
import { useViewingForm, VIEWING_MINUTES, VIEWING_STATUSES, type Appointment } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet header wears the section's identity tile.
const SEARCH_SECTION = { id: 'search', Icon: sectionIconFor('search') };

interface AppointmentModalProps {
  open: boolean;
  /** The viewing to edit. Leave it out to book one. */
  appointment?: Appointment;
  apartmentId: string;
  /** Books in this slot, from a hold on the calendar. */
  initialScheduledAt?: Date;
  onClose: () => void;
  /** Closes the sheet and runs what it saves or removes. */
  onWrite: (write: () => void) => void;
}

/** Give it a new `key` for each opening: the fields start from the viewing once. */
export function AppointmentModal({ open, appointment, apartmentId, initialScheduledAt, onClose, onWrite }: AppointmentModalProps) {
  const { group, currentUserId, userSettings } = useDataCache();
  const form = useViewingForm({ groupId: group?.id, currentUserId, userSettings, appointment, apartmentId, at: initialScheduledAt });
  const { home, agent, remove } = form;
  const save = () => {
    const write = form.submit();
    if (write) onWrite(write);
  };

  return (
    <ItemFormSheet
      section={SEARCH_SECTION}
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title={appointment ? 'Edit appointment' : 'Book appointment'}
      previewContent={
        <>
          <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-medium text-foreground">
            {home?.address ?? 'Appointment'}
            {home?.suburb ? ` (${home.suburb})` : ''}
          </Text>
          {appointment && (
            <Text className="shrink-0 text-xs font-medium text-muted-foreground">
              {VIEWING_STATUSES.find((o) => o.value === form.status)?.label}
            </Text>
          )}
        </>
      }
      onSubmit={save}
      onDelete={remove ? () => onWrite(remove) : undefined}
      deleteLabel="Remove"
      deleteConfirmTitle={appointment ? 'Remove this appointment?' : undefined}
      deleteConfirmMessage="This can't be undone."
    >
      {agent && (
        <View className="flex-row items-center gap-2 rounded-lg bg-muted/50 p-2.5">
          <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: agent.color }} />
          <Text className="text-sm font-medium text-foreground">{agent.name}</Text>
          {agent.phone && <Text className="text-sm text-muted-foreground">{agent.phone}</Text>}
        </View>
      )}

      {form.asksAgent && (
        <FieldRow label="Agent (optional)" hint={form.agentName.trim() ? 'Agent will be saved to this listing and your settings' : undefined}>
          <View className="gap-1.5">
            <Input value={form.agentName} onChangeText={form.setAgentName} placeholder="Agent name" />
            <Input value={form.agentPhone} onChangeText={form.setAgentPhone} placeholder="Agent phone (optional)" keyboardType="phone-pad" />
          </View>
        </FieldRow>
      )}

      <FieldRow label="Date">
        <View className="rounded-lg border border-border bg-muted/30 py-2">
          <DatePicker value={form.date} onChange={form.setDate} />
        </View>
      </FieldRow>

      <FieldRow label="Time">
        <View className="rounded-lg border border-border bg-muted/30 py-2">
          <TimePicker value={form.time} onChange={form.setTime} />
        </View>
      </FieldRow>

      <FieldRow label="Duration">
        <SegmentedControl
          options={VIEWING_MINUTES.map((d) => ({ value: String(d), label: d < 60 ? `${d}m` : '1hr' }))}
          value={String(form.minutes)}
          onChange={(v) => form.setMinutes(Number(v))}
        />
      </FieldRow>

      {appointment && (
        <FieldRow label="Status">
          <SegmentedControl options={VIEWING_STATUSES} value={form.status} onChange={form.setStatus} wrap size="sm" />
        </FieldRow>
      )}

      <FieldRow label="Notes">
        <Input
          value={form.notes}
          onChangeText={form.setNotes}
          placeholder="e.g. Bring tape measure"
          multiline
          numberOfLines={2}
          className="h-16 py-2"
          textAlignVertical="top"
        />
      </FieldRow>
    </ItemFormSheet>
  );
}
