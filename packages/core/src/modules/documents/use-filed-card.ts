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
import { deleteReminders, readReminderKey, reminderKey, syncReminder } from '../../reminders';
import { reportError } from '../../report';
import { todayISO } from '../../date-utils';
import { useModules } from '../../modules-store';
import type { ApiClient } from '../../api-client';
import { fileActionDonePatch, fileActionRefused, fileActions, fileActionsDone, runFileAction, undoFileAction, undoOrder, forgetToldPatch, type FileActionDone, type FileActionKind } from './file-actions';
import { messageChanges, type AssistantApi, type AssistantChange } from '../assistant/assistant-api';
import {
  answeredPatch,
  closeFiled,
  filedBatch$,
  filedWasUndone,
  filedChips,
  filedTitle,
  markFiledUndone,
  filedTold$,
  openSuggestions,
  putFiledTold,
  suggestionAsk,
  toldCost,
  toldFacts,
  takenReminders,
  tellPrompt,
  type FiledTold,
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
  /** Rooftap is still working on what it was told about it: the other buttons wait. */
  asking: boolean;
}

// Outside the hook, like the card itself: a bill can be read for a minute, and
// a person who leaves Documents and comes back must not be able to add it again.
/** Suggestions and offers being done right now, so a second tap never does one twice. */
const pending = new Set<string>();
/** The offer being done now, by file. */
const busy$ = observable<Record<string, FileActionKind>>({});

/** The files Rooftap is working on now. Outlives the card, which can be closed and opened again meanwhile. */
const asking$ = observable<Record<string, true>>({});

function setAsking(docIds: string[], on: boolean): void {
  const next = { ...asking$.peek() };
  for (const id of docIds) {
    if (on) next[id] = true;
    else delete next[id];
  }
  asking$.set(next);
}

/** Asks the person took back before Rooftap answered. */
const cancelled = new Set<string>();

/** Takes back every change of one reply that can be, and gives those; says so when one could not. */
async function undoChanges(assistant: Pick<AssistantApi, 'undoChange'>, messageId: string, changes: AssistantChange[], onFailed: (message: string) => void): Promise<AssistantChange[]> {
  const back: AssistantChange[] = [];
  let failed = false;
  for (const [i, c] of changes.entries()) {
    if (!c.undo || c.undone) continue;
    try {
      await assistant.undoChange(messageId, i);
      back.push(c);
    } catch (e) {
      failed = true;
      reportError('[documents] could not undo a change Rooftap made', e instanceof Error ? e.message : String(e));
    }
  }
  if (failed) onFailed('Could not take back everything Rooftap did. Check it in the Assistant.');
  return back;
}

/** Turns down what a reply still holds, so nothing said no to on the card can be said yes to in the chat later. */
async function turnDown(assistant: Pick<AssistantApi, 'decide'>, messageId: string): Promise<void> {
  await assistant.decide(messageId, 'decline').catch((e: unknown) => reportError('[documents] could not turn down what Rooftap held', e instanceof Error ? e.message : String(e)));
}

export function useFiledCard({
  supabase,
  api,
  groupId,
  userId,
  folders,
  onListing,
  onFailed,
  assistant = null,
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
  /** The Assistant, when this household has it on; without it the card has no Tell line and no link suggestions. */
  assistant?: Pick<AssistantApi, 'send' | 'undoChange' | 'decide' | 'messages'> | null;
}) {
  const { feature } = useModules();
  const busy = use$(busy$);
  const asking = use$(asking$);
  const stored = use$(filedBatch$);
  const told = use$(filedTold$);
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
      // Told to add it to Costs already: a tap must not add the same money twice.
      const paid = toldCost(told, row.id);
      const suggestions = file.reading ? [] : openSuggestions(row, { assistant: !!assistant }).filter((s) => !(paid && s.kind === 'cost'));
      const actions = file.reading
        ? []
        : fileActions(row, { feature, listing: !!onListing, suggested: new Set(suggestions.map((s) => s.kind)) }).filter((k) => !(paid && (k === 'cost' || k === 'grocery')));
      return [{ file, row, chips: filedChips(row, folders), suggestions, actions, done: fileActionsDone(row), busy: busy[row.id] ?? null, asking: !!asking[row.id] }];
    });
    // Only whether listings can start here matters, not which closure starts one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch, rows, folders, feature, busy, asking, told, !onListing, !assistant]);

  /** Notes the costs Rooftap added on the one file it was told about. */
  const rememberCosts = useCallback(
    (docIds: string[], changes: AssistantChange[]) => {
      for (const c of docIds.length === 1 ? changes : []) {
        const row = c.tool === 'create_cost_item' && c.id ? current(docIds[0]) : undefined;
        if (row && c.id) patchRow(row.id, fileActionDonePatch(row, { kind: 'cost', id: c.id, amount: null, told: true, at: Date.now() }));
      }
    },
    [current, patchRow],
  );

  /**
   * Tells the Assistant what to do with these files (all on the card when
   * none are named). Resolves to the told entry as it ended.
   */
  const tell = useCallback(
    async (text: string, only?: FiledEntry[]): Promise<FiledTold | null> => {
      const words = text.trim();
      const files = (only ?? entries).filter((e) => !filedWasUndone(e.row.id));
      // A bill being added right now is not told about at the same time: both could add it.
      if (!assistant || !words || files.length === 0 || files.some((e) => pending.has(`act:${e.row.id}`) || asking$.peek()[e.row.id])) return null;
      const folderName = (id: string | null) => folders.find((f) => f.id === id)?.name ?? null;
      const entry: FiledTold = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        docIds: files.map((e) => e.row.id),
        text: words,
        state: 'asking',
        reply: null,
        messageId: null,
        conversationId: null,
        changes: [],
        held: false,
      };
      putFiledTold(entry);
      setAsking(entry.docIds, true);
      const prompt = tellPrompt(
        files.map((e) => ({ docId: e.row.id, title: e.row.title, filename: e.row.filename, docType: e.row.doc_type, folder: folderName(e.row.folder_id ?? null), facts: toldFacts(e.row) })),
        words,
      );
      try {
        const res = await assistant.send({ text: prompt, kind: 'quick', screen: '/documents' });
        const reply = res.messages.findLast((m) => m.role === 'assistant');
        // Undo came while Rooftap was working: what it did goes back too.
        const holds = reply?.proposal?.state === 'pending';
        const closed = !filedTold$.peek().some((t) => t.id === entry.id);
        if (reply && holds && closed) await turnDown(assistant, reply.id);
        if (cancelled.has(entry.id)) {
          if (reply) await undoChanges(assistant, reply.id, reply.changes ?? [], onFailed);
          return null;
        }
        const done: FiledTold = {
          ...entry,
          state: 'done',
          reply: reply?.content.trim() || null,
          messageId: reply?.id ?? null,
          conversationId: res.conversation.id,
          changes: reply?.changes ?? [],
          held: holds,
          heldTools: holds ? (reply?.proposal?.items.map((i) => i.tool) ?? []) : [],
          heldDocs: holds ? (reply?.proposal?.items.map((i) => String(i.args.document_id ?? '')) ?? []) : [],
        };
        // The card was closed meanwhile: the answer has nowhere to show, and never joins the next card.
        if (filedTold$.peek().some((t) => t.id === entry.id)) putFiledTold(done);
        // Kept on the file too, so the card opened again later never offers the same money twice.
        rememberCosts(entry.docIds, done.changes);
        return done;
      } catch (e) {
        const failed: FiledTold = { ...entry, state: 'failed', reply: e instanceof Error && e.message ? e.message : "Rooftap couldn't do that. Try again." };
        if (filedTold$.peek().some((t) => t.id === entry.id)) putFiledTold(failed);
        return failed;
      } finally {
        setAsking(entry.docIds, false);
      }
    },
    [assistant, entries, folders, rememberCosts, onFailed],
  );

  /** A cost Rooftap added and then took back can be added again. */
  const forgetTold = useCallback(
    (docIds: string[], change: AssistantChange) => {
      if (change.tool !== 'create_cost_item' || !change.id) return;
      for (const id of docIds) {
        const row = current(id);
        if (row) patchRow(id, forgetToldPatch(row, change.id));
      }
    },
    [current, patchRow],
  );

  /** Yes or no to what Rooftap holds for an OK, right on the card. A yes shows each change with its Undo. */
  const decide = useCallback(
    async (toldId: string, yes: boolean): Promise<FiledTold | null> => {
      const entry = filedTold$.peek().find((t) => t.id === toldId);
      if (!assistant || !entry?.held || !entry.messageId || entry.state !== 'done') return null;
      if (entry.docIds.some((id) => asking$.peek()[id])) return null;
      // Its bill is being added by a tap right now: a yes could add it twice.
      if (yes && entry.docIds.some((id) => pending.has(`act:${id}`))) return null;
      putFiledTold({ ...entry, state: 'asking' });
      setAsking(entry.docIds, true);
      const put = (next: FiledTold) => {
        if (filedTold$.peek().some((t) => t.id === toldId)) putFiledTold(next);
        return next;
      };
      try {
        const res = await assistant.decide(entry.messageId, yes ? 'confirm' : 'decline');
        // As the server numbers them for Undo: the reply's own changes, then each approved one's.
        const changes = messageChanges(res.message);
        if (cancelled.has(toldId)) {
          await undoChanges(assistant, entry.messageId, changes, onFailed);
          return null;
        }
        rememberCosts(entry.docIds, changes.slice(entry.changes.length));
        return put({ ...entry, held: false, heldTools: [], changes, reply: res.outcome?.content || entry.reply, partial: yes && !res.outcome?.outcome });
      } catch (e) {
        reportError('[documents] could not answer what Rooftap asked', e instanceof Error ? e.message : String(e));
        // The yes may have gone through with its answer lost, or was given in the chat: the reply itself says.
        const now = entry.conversationId
          ? (
              await assistant.messages(entry.conversationId).catch((err: unknown) => {
                reportError('[documents] could not read the chat again', err instanceof Error ? err.message : String(err));
                return null;
              })
            )?.messages.find((m) => m.id === entry.messageId)
          : undefined;
        if (now?.proposal && now.proposal.state !== 'pending') {
          const changes = messageChanges(now);
          rememberCosts(entry.docIds, changes.slice(entry.changes.length));
          return put({ ...entry, held: false, heldTools: [], changes });
        }
        onFailed('Could not do that. Try again.');
        put(entry);
        return null;
      } finally {
        setAsking(entry.docIds, false);
      }
    },
    [assistant, onFailed, rememberCosts],
  );

  /** Takes back one change a told reply made. */
  const undoTold = useCallback(
    async (toldId: string, index: number) => {
      const entry = filedTold$.peek().find((t) => t.id === toldId);
      const change = entry?.changes[index];
      // While a yes is being carried out, the reply is still changing.
      if (!assistant || !entry?.messageId || entry.state === 'asking' || !change?.undo || change.undone) return;
      try {
        const res = await assistant.undoChange(entry.messageId, index);
        const now = filedTold$.peek().find((t) => t.id === toldId) ?? entry;
        putFiledTold({ ...now, changes: now.changes.map((c, i) => (i === index ? res.change : c)) });
        forgetTold(entry.docIds, change);
      } catch (e) {
        reportError('[documents] could not undo a change Rooftap made', e instanceof Error ? e.message : String(e));
        onFailed('Could not undo that. Try again.');
      }
    },
    [assistant, onFailed, forgetTold],
  );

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
      // Rooftap may be adding this very bill.
      if ((kind === 'cost' || kind === 'grocery') && (asking$.peek()[docId] || toldCost(filedTold$.peek(), docId))) return false;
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
        if (s.kind === 'link') {
          // The Assistant finds what to link, so a tap works like telling it.
          let out = await tell(suggestionAsk(s), [entry]);
          // The tap on Link is the yes to linking this file, and to nothing else.
          if (out?.held && out.heldTools?.length && out.heldTools.every((t) => t === 'link_document') && out.heldDocs?.every((id) => id === docId)) out = await decide(out.id, true);
          // It found nothing to link (its answer says so): the suggestion stays open.
          if (!out || out.held || !out.changes.length || filedWasUndone(docId)) return;
        } else if (s.kind === 'reminder' && s.date) {
          const row = current(docId) ?? entry.row;
          const today = todayISO();
          const made = await syncReminder(supabase, {
            groupId,
            templateKey: key,
            // The suggestion's date is the day to be reminded, never one already gone.
            date: s.date < today ? today : s.date,
            due: s.date < today ? today : s.date,
            // A tap is a new ask: whatever an earlier suggestion left under this key gives way.
            previous: { date: null, title: '' },
            asked: true,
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
    [groupId, supabase, current, answer, act, tell, decide],
  );

  const dismiss = useCallback((entry: FiledEntry, s: OpenSuggestion) => answer(entry.row.id, [s.index]), [answer]);

  const acceptAll = useCallback(async () => {
    for (const entry of entries) for (const s of entry.suggestions) if (!filedWasUndone(entry.row.id)) await take(entry, s);
  }, [entries, take]);

  /** Puts every file on the card back as it came in, removes reminders taken from it, and closes the card. */
  const undo = useCallback(async () => {
    if (!batch || !groupId) return;
    const files = batch.files.filter((f) => !f.again);
    markFiledUndone(files.map((f) => f.docId));
    const toldNow = filedTold$.peek();
    closeFiled();
    // What Rooftap did when told goes back too, where it can.
    // The ids are for the files not in the store, which forgetTold can't reach.
    const back: string[] = [];
    if (assistant) {
      // All of them before the first wait: an answer can come in during it.
      for (const t of toldNow) if (t.state === 'asking') cancelled.add(t.id);
      // Nothing it still holds can be said yes to in the chat later.
      for (const t of toldNow) {
        if (t.held && t.messageId && t.state === 'done') await turnDown(assistant, t.messageId);
      }
      for (const t of toldNow) {
        // A yes still being carried out takes back everything itself, once it is done.
        if (!t.messageId || t.state === 'asking') continue;
        for (const c of await undoChanges(assistant, t.messageId, t.changes, onFailed)) {
          forgetTold(t.docIds, c);
          if (c.id) back.push(c.id);
        }
      }
    }
    const failed = (e: unknown) => reportError('[documents] could not undo a filed file', e instanceof Error ? e.message : String(e));
    type Saved = Pick<Document, 'id' | 'group_id' | 'metadata' | 'deleted'>;
    const saved: { file: FiledFile; row: Saved; inStore: boolean }[] = [];
    // One file that fails is reported; the rest are still put back.
    for (const file of files) {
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
        // Every reminder the file has goes: ones taken from the card, and the
        // one the edit form makes when an end date is set from it.
        const keys = [reminderKey('document', file.docId, 'expiry'), ...takenReminders(row).map((i) => readReminderKey(file.docId, i))];
        await deleteReminders(supabase, groupId, keys).catch((e: unknown) => {
          reportError('[documents] could not remove a reminder', e instanceof Error ? e.message : String(e));
          onFailed('Could not remove the reminder. Delete it in Tasks.');
        });
        const patch = undoPatch(file, back.reduce((r, id) => ({ ...r, ...forgetToldPatch(r, id) }), row));
        if (inStore) patchRow(file.docId, patch);
        else {
          const { error } = await supabase.from('documents').update(patch).eq('id', file.docId).eq('deleted', false);
          if (error) reportError('[documents] could not undo a filed file', error.message);
        }
      } catch (e) {
        failed(e);
      }
    }
  }, [batch, groupId, supabase, current, patchRow, onFailed, assistant, forgetTold]);

  /** Closes the card. What Rooftap still holds is turned down: nobody said yes to it. */
  const looksRight = useCallback(() => {
    const told = filedTold$.peek();
    closeFiled();
    if (assistant) for (const t of told) if (t.held && t.messageId && t.state === 'done') void turnDown(assistant, t.messageId);
  }, [assistant]);

  const suggestionCount = entries.reduce((n, e) => n + e.suggestions.length, 0);

  return {
    open: entries.length > 0,
    title: batch?.files.every((f) => f.again) ? 'Suggestions' : filedTitle(total, reading),
    /** Moves each time the card is opened, so the page can bring it into view. */
    openedAt: batch?.openedAt ?? 0,
    /** False when every file was opened again for its suggestions: there is nothing to put back. */
    canUndo: !!batch?.files.some((f) => !f.again),
    entries,
    reading,
    suggestionCount,
    take,
    act,
    dismiss,
    acceptAll,
    undo,
    looksRight,
    /** The Tell line shows only when the household has the Assistant. */
    canTell: !!assistant,
    told: batch ? told : [],
    tell,
    undoTold,
    decide,
  };
}
