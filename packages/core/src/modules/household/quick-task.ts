// The one-line add for to-dos: Home's add line and the Tasks list's quick
// add, on web and phone. A title alone adds a to-do due today, for you. Words
// in it work as they do in the sheet (Hearth §13.14): "tomorrow", "5pm",
// "@sam" and "just me" set the date, time, person and privacy, and leave the
// title as it saves. The line's lock chip sets "Just me" without typing.

import { assigneePatch } from '../../assignees';
import { matchTitleWords, stripTitleWords, titleMatchLabel, type TitleMatch } from '../../item-sheet';
import type { HouseholdTask } from '../../types';

export interface QuickTaskOptions {
  today: string;
  userId: string | null;
  /** Household members, first names, so "@sam" finds Sam. */
  people?: readonly { id: string; name: string }[];
  /** The lock chip's state: on starts the to-do as Just me. */
  privateChip: boolean;
  /** Words (lowercase) the person turned back into text. */
  ignore?: readonly string[];
  /** The day it is due when the title names none: the day heading it was added under. Today when unset. */
  defaultDue?: string;
}

/** What the line will add, read from the title as it is typed. */
export interface QuickTaskPreview {
  /** The words that set a field, for the line to light. */
  words: TitleMatch[];
  /** The title without those words: what saves. */
  title: string;
  dueDate: string;
  dueTime: string | null;
  assignees: string[];
  private: boolean;
  /** The date chip's words when a date word is lit: "Tomorrow", "Fri". Null when the title names no date. */
  dueLabel: string | null;
}

export function quickTaskPreview(raw: string, o: QuickTaskOptions): QuickTaskPreview {
  const words = matchTitleWords(raw, { today: o.today, people: o.people, ignore: o.ignore, justMe: !!o.userId });
  let dueDate = o.defaultDue || o.today;
  let dueTime: string | null = null;
  let assignees: string[] = o.userId ? [o.userId] : [];
  let isPrivate = o.privateChip && !!o.userId;
  let named = false;
  for (const w of words) {
    if (w.kind === 'due') dueDate = w.value;
    else if (w.kind === 'time') dueTime = w.value;
    else if (w.kind === 'private') isPrivate = !!o.userId;
    else {
      assignees = named ? [...assignees, w.value] : [w.value];
      named = true;
    }
  }
  // Someone else named on the line makes it shared, unless "just me" came after.
  const lastWho = words.filter((w) => w.kind === 'who').pop();
  const lastPrivate = words.filter((w) => w.kind === 'private').pop();
  if (named && assignees.some((id) => id !== o.userId) && (!lastPrivate || (lastWho && lastWho.start > lastPrivate.start))) {
    isPrivate = false;
  }
  if (isPrivate) assignees = o.userId ? [o.userId] : [];
  const dateWord = words.find((w) => w.kind === 'due');
  return {
    words,
    title: words.length ? stripTitleWords(raw, words) : raw.trim(),
    dueDate,
    dueTime,
    assignees,
    private: isPrivate,
    dueLabel: dateWord ? titleMatchLabel(dateWord, o.today) : null,
  };
}

/** The new row for a preview. `many` is false on a server older than the assignees list. */
export function quickTaskRow(
  preview: QuickTaskPreview,
  o: { id: string; groupId: string; many: boolean },
): HouseholdTask {
  return {
    id: o.id,
    group_id: o.groupId,
    title: preview.title,
    due_date: preview.dueDate,
    due_time: preview.dueTime,
    offset_days: null,
    recurrence_days: null,
    done: false,
    completed_at: null,
    ...assigneePatch(preview.assignees, o.many),
    private: preview.private,
    template_key: null,
    notes: null,
    sort_order: 0,
    priority: 'medium',
    deleted: false,
    // Null timestamps mark an insert for the synced store.
    created_at: null as unknown as string,
    updated_at: null as unknown as string,
  };
}

/**
 * The lock chip's tap. It sets the state the person sees: when "just me" is
 * lit in the title, turning the chip off keeps those words as text.
 */
export function toggleQuickPrivate(preview: QuickTaskPreview): { privateChip: boolean; ignore: string[] } {
  const lit = preview.words.filter((w) => w.kind === 'private').map((w) => w.raw.toLowerCase());
  return preview.private ? { privateChip: false, ignore: lit } : { privateChip: true, ignore: [] };
}
