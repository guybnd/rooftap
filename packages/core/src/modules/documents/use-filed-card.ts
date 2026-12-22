'use client';

// HOUP-1055: the Filed card's state and actions, for both apps' cards
// (filed-card.ts has the rules). Reads the files on the card from the synced
// documents store, so a chip changed anywhere (the edit sheet, another
// device, the read coming back) shows on the card at once.

import { useCallback, useEffect, useMemo } from 'react';
import { use$ } from '@legendapp/state/react';
import { observable, type Observable } from '@legendapp/state';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Document } from '../../types';
import { documents$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreHelpers } from '../../data/create-group-store';
import { deleteReminders, readReminderKey, syncReminder } from '../../reminders';
import { reportError } from '../../report';
import { todayISO } from '../../date-utils';
import { useModules } from '../../modules-store';
import type { ApiClient } from '../../api-client';
import { fileActionDonePatch, fileActionRefused, fileActions, fileActionsDone, runFileAction, undoFileAction, undoOrder, type FileActionDone, type FileActionKind } from './file-actions';
import {
  answeredPatch,
  closeFiled,
  filedBatch$,
  filedWasUndone,
  filedChips,
  filedTitle,
  markFiledUndone,
  openSuggestions,
  takenReminders,
  undoPatch,
  type FiledChip,
  type FiledFile,
  type OpenSuggestion,
} from './filed-card';

export interface FiledEntry {
  file: FiledFile;
  row: Document;
  chips: FiledChip[];
  suggestions: OpenSuggestion[];
  /** What one tap can turn the file into (file-actions.ts). */
  actions: FileActionKind[];
  /** What it was turned into from here. */
  done: FileActionDone[];
  /** The one being done now. */
  busy: FileActionKind | null;
}

// Outside the hook, like the card itself: a bill can be read for a minute, and
// a person who leaves Documents and comes back must not be able to add it again.
/** Suggestions and offers being done right now, so a second tap never does one twice. */
const pending = new Set<string>();
/** The offer being done now, by file. */
const busy$ = observable<Record<string, FileActionKind>>({});

export function useFiledCard({
  supabase,
  api,
  groupId,
  userId,
  folders,
  onListing,
  onFailed,
}: {
  supabase: SupabaseClient;
  api: ApiClient;
  groupId: string | null | undefined;
  userId: string | null | undefined;
  folders: ReadonlyArray<{ id: string; name: string }>;
  /** Starts a listing from a saved picture. Left out where the app can't. */
  onListing?: (row: Document) => Promise<void> | void;
  /** Something the person tapped could not be done: say so. */
  onFailed: (message: string) => void;
}) {
  const { feature } = useModules();
  const busy = use$(busy$);
  const stored = use$(filedBatch$);
  // A card from another household (the person switched) is closed, never shown here.
  const batch = stored && stored.groupId === groupId ? stored : null;
  useEffect(() => {
    if (stored && stored.groupId !== groupId) closeFiled();
  }, [stored, groupId]);

  const store$ = documents$(groupId ?? '');
  const ids = useMemo(() => new Set(batch?.files.map((f) => f.docId) ?? []), [batch]);
  const rows = useRows(store$, (r) => ids.has(r.id));
  const { patchRow } = useStoreHelpers(store$, userId);
  /** The row as it is now, not as the render that drew the button saw it. */
  const current = useCallback(
    (id: string) => (store$ as unknown as Record<string, Observable<Document | undefined>>)[id].peek(),
    [store$],
  );

  const entries = useMemo<FiledEntry[]>(() => {
    if (!batch) return [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    return batch.files.flatMap((file) => {
      const row = byId.get(file.docId);
      if (!row || row.deleted) return [];
      const suggestions = file.reading ? [] : openSuggestions(row);
      const actions = file.reading ? [] : fileActions(row, { feature, listing: !!onListing, suggested: new Set(suggestions.map((s) => s.kind)) });
      return [{ file, row, chips: filedChips(row, folders), suggestions, actions, done: fileActionsDone(row), busy: busy[row.id] ?? null }];
    });
    // Only whether listings can start here matters, not which closure starts one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch, rows, folders, feature, busy, !onListing]);

  const total = batch?.files.length ?? 0;
  const reading = batch?.files.filter((f) => f.reading).length ?? 0;

  /** Marks suggestions answered on the row as it is now, so two quick taps both count. */
  const answer = useCallback(
    (docId: string, indexes: number[]) => {
      const row = current(docId);
      if (row) patchRow(docId, answeredPatch(row, indexes));
    },
    [current, patchRow],
  );

  /** Turns the file into something else with one tap. False when it could not. */
  const act = useCallback(
    async (docId: string, kind: FileActionKind, known?: { amount: number | null; date: string | null }): Promise<boolean> => {
      const row = current(docId);
      // One at a time per file: a bill being added as a cost can't become a shop too.
      const key = `act:${docId}`;
      if (!row || row.deleted || filedWasUndone(docId) || pending.has(key) || fileActionRefused(row, kind)) return false;
      pending.add(key);
      busy$.set({ ...busy$.peek(), [docId]: kind });
      try {
        if (kind === 'listing') {
          await onListing?.(row);
          return true;
        }
        const done = await runFileAction(kind, { supabase, api, row }, known);
        if (!done) {
          onFailed(kind === 'reminder' ? 'Could not add the reminder. Try again.' : 'Could not add the bill. Try again.');
          return false;
        }
        const now = current(docId);
        // Undo, or a delete, came while it was being added: take it back too.
        if (!now || now.deleted || filedWasUndone(docId)) {
          await undoFileAction(supabase, row, done).catch((e: unknown) => reportError('[documents] could not take back a file action', e instanceof Error ? e.message : String(e)));
          return false;
        }
        patchRow(docId, fileActionDonePatch(now, done));
        return true;
      } catch (e) {
        reportError('[documents] a file action failed', e instanceof Error ? e.message : String(e));
        onFailed('Could not open the picture. Try again.');
        return false;
      } finally {
        pending.delete(key);
        const { [docId]: _done, ...rest } = busy$.peek();
        busy$.set(rest);
      }
    },
    [api, supabase, current, patchRow, onListing, onFailed],
  );

  /** Does what a suggestion says, then marks it taken. A failed write leaves it open; Undo meanwhile wins. */
  const take = useCallback(
    async (entry: FiledEntry, s: OpenSuggestion) => {
      const docId = entry.row.id;
      const key = readReminderKey(docId, s.index);
      if (!groupId || filedWasUndone(docId) || pending.has(key)) return;
      pending.add(key);
      try {
        if (s.kind === 'reminder' && s.date) {
          const row = current(docId) ?? entry.row;
          const today = todayISO();
          const made = await syncReminder(supabase, {
            groupId,
            templateKey: key,
            // The suggestion's date is the day to be reminded, never one already gone.
            date: s.date < today ? today : s.date,
            dueOnDate: true,
            title: s.label.length <= 60 ? `${row.title || row.filename}: ${s.label}` : `Remind: ${row.title || row.filename}`,
            notes: row.expiry_date ? `From Documents. Expires: ${row.expiry_date}.` : 'From Documents.',
          }).catch((e: unknown) => {
            reportError('[documents] could not add a suggested reminder', e instanceof Error ? e.message : String(e));
            return null;
          });
          if (!made) return;
          // Undo came while the reminder was being made: take it back too.
          if (filedWasUndone(docId)) {
            await deleteReminders(supabase, groupId, [key]);
            return;
          }
        }
        // Already paid (another suggestion, or a tap meanwhile): just answered, never added twice.
        const now = current(docId);
        if (s.kind === 'cost' && now && !fileActionRefused(now, 'cost') && !(await act(docId, 'cost', { amount: s.amount, date: s.date }))) return;
        answer(docId, [s.index]);
      } finally {
        pending.delete(key);
      }
    },
    [groupId, supabase, current, answer, act],
  );

  const dismiss = useCallback((entry: FiledEntry, s: OpenSuggestion) => answer(entry.row.id, [s.index]), [answer]);

  const acceptAll = useCallback(async () => {
    for (const entry of entries) for (const s of entry.suggestions) if (!filedWasUndone(entry.row.id)) await take(entry, s);
  }, [entries, take]);

  /** Puts every file on the card back as it came in, removes reminders taken from it, and closes the card. */
  const undo = useCallback(async () => {
    if (!batch || !groupId) return;
    markFiledUndone(batch.files.map((f) => f.docId));
    closeFiled();
    const failed = (e: unknown) => reportError('[documents] could not undo a filed file', e instanceof Error ? e.message : String(e));
    type Saved = Pick<Document, 'id' | 'group_id' | 'metadata' | 'deleted'>;
    const saved: { file: FiledFile; row: Saved; inStore: boolean }[] = [];
    // One file that fails is reported; the rest are still put back.
    for (const file of batch.files) {
      try {
        const inStore = current(file.docId);
        const row = inStore ?? ((await supabase.from('documents').select('id, group_id, metadata, deleted').eq('id', file.docId).maybeSingle()).data as Saved | null);
        if (row && !row.deleted) saved.push({ file, row, inStore: !!inStore });
      } catch (e) {
        failed(e);
      }
    }
    // Across all files, not file by file: two bills of one shop come off in the opposite order.
    for (const { row, done } of undoOrder(saved.flatMap(({ row }) => fileActionsDone(row).map((done) => ({ row, done }))))) {
      // The file itself still goes back when its cost can't be reached (offline).
      await undoFileAction(supabase, row, done).catch((e: unknown) => {
        reportError('[documents] could not take back a file action', e instanceof Error ? e.message : String(e));
        onFailed(done.kind === 'cost' ? 'Could not remove the cost. Delete it in Costs.' : done.kind === 'grocery' ? "Could not take the bill off today's shop. Change it in Groceries." : 'Could not remove the reminder. Delete it in Tasks.');
      });
    }
    for (const { file, row, inStore } of saved) {
      try {
        const taken = takenReminders(row);
        if (taken.length) await deleteReminders(supabase, groupId, taken.map((i) => readReminderKey(file.docId, i)));
        const patch = undoPatch(file, row);
        if (inStore) patchRow(file.docId, patch);
        else {
          const { error } = await supabase.from('documents').update(patch).eq('id', file.docId).eq('deleted', false);
          if (error) reportError('[documents] could not undo a filed file', error.message);
        }
      } catch (e) {
        failed(e);
      }
    }
  }, [batch, groupId, supabase, current, patchRow, onFailed]);

  const suggestionCount = entries.reduce((n, e) => n + e.suggestions.length, 0);

  return {
    open: entries.length > 0,
    title: filedTitle(total, reading),
    entries,
    reading,
    suggestionCount,
    take,
    act,
    dismiss,
    acceptAll,
    undo,
    looksRight: closeFiled,
  };
}
