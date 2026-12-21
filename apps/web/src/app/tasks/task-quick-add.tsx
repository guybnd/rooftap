'use client';

// The one-line to-do add on Home and the Tasks list. Type and press Enter:
// it adds a to-do due today, for you, and stays open for the next one.
// "tomorrow", "5pm", "@sam" and "just me" in the title work as in the sheet
// (core quick-task.ts), and the lock chip makes it "Just me" without typing.
// The chip starts from Settings > Tasks > Task defaults and keeps what you
// last picked while the page is open. Phone twin:
// apps/mobile/src/features/tasks/task-quick-add.tsx.

import { useMemo, useState, type ReactNode } from 'react';
import { CalendarDays, Lock, Plus } from "@/components/ui/icons";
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
import { cn } from '@/lib/utils';
import { tick } from '@/lib/haptics';
import { memberLabel } from '../setup/member-label';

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
  /** Esc, or leaving the empty line, closes it (Home's day line). */
  onClose?: () => void;
  /** Sits at the end of the line, after Add. */
  trailing?: ReactNode;
  className?: string;
}) {
  const { groupMembers, memberProfiles, currentUserId, userSettings } = useDataCache();
  const modules = useModules();
  const many = modules.server('household.assignees');
  const startPrivate = newTaskStartsPrivate(userSettings?.tasks_default_private, modules.server('tasks.default-private'));
  const [title, setTitle] = useState('');
  // null until the person taps the chip: until then it follows the setting.
  const [chip, setChip] = useState<boolean | null>(null);
  const [ignore, setIgnore] = useState<string[]>([]);
  const people = useMemo(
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
    onAdd(quickTaskRow(preview, { id: crypto.randomUUID(), groupId, many }));
    tick();
    setTitle('');
    setIgnore([]);
  };

  const toggleChip = () => {
    const next = toggleQuickPrivate(preview);
    setChip(next.privateChip);
    setIgnore((i) => [...i, ...next.ignore]);
  };

  return (
    <div
      className={cn(
        'flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 transition-colors focus-within:border-primary',
        className
      )}
    >
      <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <input
        id="task-quick-add"
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            add();
          } else if (e.key === 'Escape' && onClose) {
            e.preventDefault();
            onClose();
          }
        }}
        onBlur={(e) => {
          // Leaving an empty line closes it, unless focus moved to its own chips.
          if (onClose && !title.trim() && !e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) onClose();
        }}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 bg-transparent py-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
      />
      {preview.dueLabel && (
        <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 text-xs text-foreground">
          <CalendarDays className="size-3" aria-hidden />
          {preview.dueLabel}
        </span>
      )}
      {currentUserId && (
        <button
          type="button"
          onClick={toggleChip}
          aria-pressed={preview.private}
          title={preview.private ? 'Only you will see it. Tap to share it.' : 'Make it Just me'}
          className={cn(
            'inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs transition-colors',
            preview.private ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:bg-muted'
          )}
        >
          <Lock className="size-3" aria-hidden />
          {preview.private ? 'Just me' : <span className="sr-only">Just me</span>}
        </button>
      )}
      {preview.title && (
        <button type="button" onClick={add} className="shrink-0 text-xs font-medium text-primary hover:text-primary/80">
          Add
        </button>
      )}
      {trailing}
    </div>
  );
}
