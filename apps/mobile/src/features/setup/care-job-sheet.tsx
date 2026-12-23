// Home care: add or edit one job (native twin of
// apps/web/src/app/setup/care/care-job-sheet.tsx). Every part of the schedule
// is the household's to change: how often, the next date, who, the reminder.
import * as React from 'react';
import { TextInput, View } from 'react-native';
import {
  Text,
  ItemFormSheet,
  FormSection,
  FieldRow,
  DetailsDisclosure,
  Input,
  SegmentedControl,
  SearchablePicker,
  Switch,
  DatePicker,
  type PickerOption,
} from '@homeup/ui';
import {
  CARE_REMIND_OPTIONS,
  careEveryLabel,
  type CareArea,
  type CareJob,
  type CareJobEdit,
  type GroupMember,
  type MemberProfiles,
  CARE_UNIT_OPTIONS,
  useCareJobForm,
  CARE_CADENCE_OPTIONS,
  CARE_AREAS,
} from '@homeup/core';
import { sectionIconFor } from '@/lib/section-icons';

const SETUP_SECTION = { id: 'setup', Icon: sectionIconFor('setup') };

const AREA_OPTIONS: PickerOption[] = CARE_AREAS.map((a) => ({ value: a.id, primary: a.label }));

export function CareJobSheet({
  open,
  onOpenChange,
  job,
  southern,
  rooms,
  groupMembers,
  memberProfiles,
  onSave,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job?: CareJob;
  southern: boolean;
  rooms: string[];
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  onSave: (edit: CareJobEdit) => void;
  onDelete?: () => void;
}) {
  const { form, set, cadence, setCadence, setEvery, month, setMonth, monthHint, monthOptions, roomOptions, whoOptions, canSubmit, submit } = useCareJobForm({
    open,
    job,
    southern,
    rooms,
    groupMembers,
    memberProfiles,
    onSave,
    onClose: () => onOpenChange(false),
  });

  return (
    <ItemFormSheet
      open={open}
      onOpenChange={onOpenChange}
      section={SETUP_SECTION}
      title={job ? 'Edit job' : 'Add a job'}
      previewContent={
        job ? (
          <View className="flex-row items-center gap-2">
            <Text className="flex-1 font-heading text-base font-semibold text-foreground" numberOfLines={1}>
              {form.title || 'Untitled job'}
            </Text>
            <Text className="text-xs text-muted-foreground">{careEveryLabel(form, southern)}</Text>
          </View>
        ) : undefined
      }
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={onDelete}
      deleteConfirmTitle="Delete this job?"
      deleteConfirmMessage="Its history goes too. To keep it but stop it, pause it instead."
    >
      <FormSection>
        <FieldRow label="Job" required>
          <Input
            autoFocus={!job}
            value={form.title}
            onChangeText={(title) => set({ title })}
            placeholder="e.g., Clean the aircon filters"
          />
        </FieldRow>
        <FieldRow label="How often">
          <SegmentedControl
            options={CARE_CADENCE_OPTIONS}
            value={cadence}
            onChange={setCadence}
            size="sm"
            accessibilityLabel="How often"
          />
        </FieldRow>
        {cadence === 'interval' ? (
          <View className="flex-row gap-3">
            <View className="w-24">
              <FieldRow label="Every">
                <Input
                  keyboardType="number-pad"
                  value={String(form.every_n)}
                  onChangeText={setEvery}
                />
              </FieldRow>
            </View>
            <View className="flex-1">
              <FieldRow label="Unit">
                <SegmentedControl options={CARE_UNIT_OPTIONS} value={form.every_unit} onChange={(every_unit) => set({ every_unit })} size="sm" accessibilityLabel="Unit" />
              </FieldRow>
            </View>
          </View>
        ) : (
          <FieldRow label="When">
            <SearchablePicker
              options={monthOptions}
              value={month}
              onChange={setMonth}
              ariaLabel="When"
            />
          </FieldRow>
        )}
        <FieldRow label="Next due" hint={job ? undefined : 'Leave empty and Rooftap picks a date that is not today.'}>
          <DatePicker value={form.next_due ?? ''} onChange={(v) => set({ next_due: v || null })} emptyLabel="Pick for us" />
        </FieldRow>
        <FieldRow label="Room">
          <SearchablePicker
            options={roomOptions}
            value={form.room}
            onChange={(room) => set({ room })}
            placeholder="Whole house"
            searchPlaceholder="Search rooms…"
            ariaLabel="Room"
          />
        </FieldRow>
      </FormSection>
      <FormSection title="Reminder">
        <View className="flex-row items-center justify-between gap-3">
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-medium text-foreground">Remind us</Text>
            <Text className="text-xs text-muted-foreground">Shows on Home and in Calendar, and sends a notification.</Text>
          </View>
          <Switch checked={form.remind} onChange={(remind) => set({ remind })} label="Remind us" />
        </View>
        {form.remind && (
          <FieldRow label="When to remind">
            <SegmentedControl
              options={CARE_REMIND_OPTIONS.map((o) => ({ value: String(o.days), label: o.label }))}
              value={String(form.remind_days_before)}
              onChange={(v) => set({ remind_days_before: Number(v) })}
              wrap
              size="sm"
              accessibilityLabel="When to remind"
            />
          </FieldRow>
        )}
        <FieldRow label="Who">
          <SearchablePicker
            options={whoOptions}
            value={form.assigned_to ?? ''}
            onChange={(v) => set({ assigned_to: v || null })}
            placeholder="Anyone"
            ariaLabel="Who does it"
          />
        </FieldRow>
      </FormSection>
      <DetailsDisclosure count={2}>
        <FormSection>
          <FieldRow label="Group">
            <SearchablePicker options={AREA_OPTIONS} value={form.area} onChange={(v) => set({ area: v as CareArea })} ariaLabel="Group" />
          </FieldRow>
          <FieldRow label="Notes">
            <TextInput
              value={form.notes ?? ''}
              onChangeText={(notes) => set({ notes })}
              placeholder="Filter size, who to call, where the manual is"
              multiline
              numberOfLines={3}
              className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-body text-foreground placeholder:text-muted-foreground"
            />
          </FieldRow>
        </FormSection>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
