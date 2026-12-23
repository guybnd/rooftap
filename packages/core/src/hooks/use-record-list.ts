'use client';

// A page that is one list of records (Cars, Places, Contacts), for both apps:
// which record is open, which one the form edits, and delete with Undo. A link
// opens one through `openId` (each app's lib/use-open-link.ts). What the page
// says about each kind is a RecordListKind in its module; the apps draw it with
// one RecordListPage each.

import { useState } from 'react';
import type { NamedRecord, RecordRowHandlers } from '../record-list';
import { undoToast } from '../undo-toast';

export interface RecordListSource<T, Input> {
  items: readonly T[];
  /** Returns the new record's id, or null when nothing was added. */
  add: (input: Input) => string | null;
  update: (id: string, input: Input) => void;
  /** Deletes and returns its undo. */
  remove: (id: string) => () => void;
}

/** What the shared list page itself uses of `useRecordList`. */
export interface RecordList<T> {
  addNew: () => void;
  openItem: (item: T) => void;
  openId: (id: string) => void;
  handlers: (item: T) => RecordRowHandlers;
}

export function useRecordList<T extends NamedRecord, Input>(
  source: RecordListSource<T, Input>,
  /** `openAdded`: open a record right after it is added. */
  { openAdded = false }: { openAdded?: boolean } = {},
) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ item: T | null } | null>(null);

  const opened = source.items.find((i) => i.id === openId) ?? null;
  const editing = form?.item ?? null;
  const remove = (item: T) => undoToast(`Deleted ${item.name}`, source.remove(item.id));
  const edit = (item: T) => setForm({ item });

  return {
    openItem: (item: T) => setOpenId(item.id),
    /** Opens a record by its id, also before its row has loaded. */
    openId: setOpenId as (id: string) => void,
    addNew: () => setForm({ item: null }),
    edit,
    handlers: (item: T): RecordRowHandlers => ({ onOpen: () => setOpenId(item.id), onEdit: () => edit(item), onDelete: () => remove(item) }),
    /** The record's own page. It makes way for the form. */
    sheet: { item: opened, open: !!opened && !form, close: () => setOpenId(null) },
    form: {
      item: editing,
      open: !!form,
      close: () => setForm(null),
      save: (input: Input) => {
        if (editing) return source.update(editing.id, input);
        const id = source.add(input);
        if (id && openAdded) setOpenId(id);
      },
      remove: editing
        ? () => {
            setForm(null);
            setOpenId(null);
            remove(editing);
          }
        : undefined,
    },
  };
}
