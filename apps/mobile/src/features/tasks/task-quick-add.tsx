// The one-line to-do add on Home's day headings and the Tasks list. Type and
// press return: it adds a to-do due that day (today on Tasks), for you, and
// stays open for the next one. "tomorrow", "5pm", "@sam" and "just me" in the
// title work as in the sheet (core quick-task.ts), and the lock chip makes it
// "Just me" without typing. The chip starts from Settings > Tasks > Task
// defaults and keeps what you last picked while the screen is open. Web twin:
// apps/web/src/app/tasks/task-quick-add.tsx.
import * as React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { CalendarDays, Lock, Plus } from '@homeup/ui/src/icons';
import { Text, cn, haptics, memberLabel } from '@homeup/ui';
import {
  newTaskStartsPrivate,
  personFirstName,
  quickTaskPreview,
  quickTaskRow,
  todayISO,
  toggleQuickPrivate,
  useModules,
  type HouseholdTask,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { randomUUID } from '@/lib/uuid';

export function TaskQuickAdd({
  groupId,
  onAdd,
  placeholder = 'Add a to-do',
  defaultDue,
  autoFocus = false,
  onClose,
  trailing,
  className,
}: {
  groupId: string;
  onAdd: (task: HouseholdTask) => void;
  placeholder?: string;
  /** Due date when the title names none (the day heading it opened under). */
  defaultDue?: string;
  autoFocus?: boolean;
  /** Leaving the empty line closes it (Home's day line). */
  onClose?: () => void;
  /** Sits at the end of the line, after Add. */
  trailing?: React.ReactNode;
  className?: string;
}) {
  const { groupMembers, memberProfiles, currentUserId, userSettings } = useDataCache();
  const modules = useModules();
  const many = modules.server('household.assignees');
  const startPrivate = newTaskStartsPrivate(userSettings?.tasks_default_private, modules.server('tasks.default-private'));
  const [title, setTitle] = React.useState('');
  // null until the person taps the chip: until then it follows the setting.
  const [chip, setChip] = React.useState<boolean | null>(null);
  const [ignore, setIgnore] = React.useState<string[]>([]);
  const people = React.useMemo(
    () => groupMembers.map((m) => ({ id: m.user_id, name: personFirstName(memberLabel(m.user_id, memberProfiles)) })),
    [groupMembers, memberProfiles]
  );
  const preview = quickTaskPreview(title, {
    today: todayISO(),
    userId: currentUserId,
    people,
    privateChip: chip ?? startPrivate,
    ignore,
    defaultDue,
  });

  const add = () => {
    if (!preview.title) return;
    onAdd(quickTaskRow(preview, { id: randomUUID(), groupId, many }));
    haptics.commit();
    setTitle('');
    setIgnore([]);
  };

  const toggleChip = () => {
    haptics.select();
    const next = toggleQuickPrivate(preview);
    setChip(next.privateChip);
    setIgnore((i) => [...i, ...next.ignore]);
  };

  return (
    <View className={cn('min-h-11 flex-row items-center gap-2 rounded-xl border border-border bg-card px-3 py-1', className)}>
      <Plus size={16} className="text-muted-foreground" />
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        onSubmitEditing={add}
        // Return adds and keeps the keyboard up for the next one.
        submitBehavior="submit"
        returnKeyType="done"
        autoFocus={autoFocus}
        onBlur={() => {
          if (onClose && !title.trim()) onClose();
        }}
        className="min-w-0 flex-1 py-2 text-body text-foreground placeholder:text-muted-foreground"
      />
      {preview.dueLabel && (
        <View className="h-7 flex-row items-center gap-1 rounded-full bg-muted px-2.5">
          <CalendarDays size={12} className="text-foreground" />
          <Text className="text-caption text-foreground">{preview.dueLabel}</Text>
        </View>
      )}
      {!!currentUserId && (
        <Pressable
          onPress={toggleChip}
          accessibilityRole="switch"
          accessibilityLabel="Just me"
          accessibilityState={{ checked: preview.private }}
          hitSlop={8}
          className={cn(
            'h-7 flex-row items-center gap-1 rounded-full border px-2.5',
            preview.private ? 'border-primary' : 'border-transparent'
          )}
        >
          <Lock size={12} className={preview.private ? 'text-primary' : 'text-muted-foreground'} />
          {preview.private && <Text className="text-caption text-primary">Just me</Text>}
        </Pressable>
      )}
      {!!preview.title && (
        <Pressable onPress={add} accessibilityRole="button" hitSlop={8}>
          <Text className="text-caption font-medium text-primary">Add</Text>
        </Pressable>
      )}
      {trailing}
    </View>
  );
}
