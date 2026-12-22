'use client';

// HOUP-1055: the Filed card's state and actions, for both apps' cards
// (filed-card.ts has the rules). Reads the files on the card from the synced
// documents store, so a chip changed anywhere (the edit sheet, another
// device, the read coming back) shows on the card at once.

import { useCallback, useEffect, useMemo } from 'react';
import { use$ } from '@legendapp/state/react';
import type { Observable } from '@legendapp/state';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Document } from '../../types';
import { documents$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreHelpers } from '../../data/create-group-store';
import { deleteReminders, readReminderKey, syncReminder } from '../../reminders';
import { reportError } from '../../report';
import { todayISO } from '../../date-utils';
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
}

export function useFiledCard({
  supabase,
  groupId,
  userId,
  folders,
}: {
  supabase: SupabaseClient;
  groupId: string | null | undefined;
  userId: string | null | undefined;
  folders: ReadonlyArray<{ id: string; name: string }>;
}) {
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
      return [{ file, row, chips: filedChips(row, folders), suggestions: file.reading ? [] : openSuggestions(row) }];
    });
  }, [batch, rows, folders]);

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

  /** Suggestions being taken right now, so a second tap does not make a second reminder. */
  const pending = useMemo(() => new Set<string>(), []);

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
        answer(docId, [s.index]);
      } finally {
        pending.delete(key);
      }
    },
    [groupId, supabase, current, answer, pending],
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
    for (const file of batch.files) {
      // One file that fails is reported; the rest are still put back.
      try {
        const inStore = current(file.docId);
        const row =
          inStore ??
          ((await supabase.from('documents').select('metadata, deleted').eq('id', file.docId).maybeSingle()).data as Pick<Document, 'metadata' | 'deleted'> | null);
        if (!row || row.deleted) continue;
        const taken = takenReminders(row);
        if (taken.length) await deleteReminders(supabase, groupId, taken.map((i) => readReminderKey(file.docId, i)));
        const patch = undoPatch(file, row);
        if (inStore) patchRow(file.docId, patch);
        else {
          const { error } = await supabase.from('documents').update(patch).eq('id', file.docId).eq('deleted', false);
          if (error) reportError('[documents] could not undo a filed file', error.message);
        }
      } catch (e) {
        reportError('[documents] could not undo a filed file', e instanceof Error ? e.message : String(e));
      }
    }
  }, [batch, groupId, supabase, current, patchRow]);

  const suggestionCount = entries.reduce((n, e) => n + e.suggestions.length, 0);

  return {
    open: entries.length > 0,
    title: filedTitle(total, reading),
    entries,
    reading,
    suggestionCount,
    take,
    dismiss,
    acceptAll,
    undo,
    looksRight: closeFiled,
  };
}
