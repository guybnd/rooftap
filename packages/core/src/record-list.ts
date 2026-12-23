// What a page that is one list of records (Cars, Places, Contacts) says about
// its records, for both apps. Plain facts, so a module's own file can hold them
// and the server can read that file; the page's state is hooks/use-record-list.ts.

import type { RowMenu } from './row-actions';

export interface NamedRecord {
  id: string;
  name: string;
}

export interface RecordRowHandlers {
  onOpen?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

/** The row menu of a record: Open, Edit, Delete (Hearth §13.7). */
export function recordRowMenu(title: string, kind: string, h: RecordRowHandlers): RowMenu {
  return {
    title,
    kind,
    actions: [
      h.onOpen && { id: 'open', label: 'Open', group: 'open', icon: 'open', run: h.onOpen },
      h.onEdit && { id: 'edit', label: 'Edit', group: 'edit', icon: 'edit', run: h.onEdit },
      h.onDelete && { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', run: h.onDelete },
    ],
  };
}

/** What a list page says about its kind of record. */
export interface RecordListKind<T> {
  /** The module's section: its colour and icon. */
  sectionId: string;
  title: string;
  lede: (items: readonly T[]) => { value: number; label: string; caption: string };
  empty: { title: string; description: string; add: string };
  /** The line under the name, if any. */
  meta: (item: T) => string | null;
  /** The row wears the "Just me" lock. */
  isPrivate?: (item: T) => boolean;
  menu: (item: T, handlers: RecordRowHandlers) => RowMenu;
}
