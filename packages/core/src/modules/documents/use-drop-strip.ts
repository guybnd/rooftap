'use client';

// What the places at the top do while files are carried (HOUP-1136, Guy's
// pick x4 of Dec 23 2026), once for the phone and the web page: which of
// Share, Remind me, Just me and Bin show for the files in hand, and what a
// drop on one does. The card goes back to its row first, then the row's tile
// jumps and a message says what happened. Bin's files leave at once and come
// back with Undo. All four are in the file's menu too.
import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { appToast } from '../../app-toast';
import { formatDate } from '../../locale';
import { reminderLeadDate } from '../../reminders';
import { reportError } from '../../report';
import { documentCountLabel } from './document-folders';
import type { UnifiedDocument } from './documents';
import { endSelectFor } from './drag-items';
import type { DropAction } from './drop-actions';
import { saveDocumentReminder } from './use-document-actions';
import type { DocumentFiling } from './use-document-filing';
import type { DocumentsPage } from './use-documents-page';

/** The tile's jump is over by then. */
const JUMP_MS = 900;
const NONE: ReadonlySet<string> = new Set();

export interface DropStripOptions {
  page: Pick<DocumentsPage, 'docs' | 'reminderByDoc' | 'load'>;
  filing: Pick<DocumentFiling, 'adopt' | 'justMeSwitch' | 'binWithUndo' | 'select'>;
  /** A stable getter (a module function). */
  getClient: () => SupabaseClient;
  /** Reminders have a page to show on (tasks.from-document). */
  remind: boolean;
  share: (doc: UnifiedDocument) => void;
}

/** What useDropStrip gives a page. */
export interface DropStripActions {
  /** The tiles for these files, in their order. */
  offer: (keys: readonly string[]) => DropAction[];
  /** Files let go over a tile. `home` ends when their cards are back on their rows, or in the bin. */
  run: (keys: readonly string[], action: DropAction, home: Promise<void>) => void;
  /** The rows whose tile jumps now. */
  jumping: ReadonlySet<string>;
}

export function useDropStrip({ page, filing, getClient, remind, share }: DropStripOptions): DropStripActions {
  const [jumping, setJumping] = useState(NONE);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const jump = (docs: readonly UnifiedDocument[]) => {
    if (timer.current) clearTimeout(timer.current);
    setJumping(new Set(docs.map((d) => d.key)));
    timer.current = setTimeout(() => setJumping(NONE), JUMP_MS);
  };

  const docsOf = (keys: readonly string[]) => keys.flatMap((key) => page.docs.find((d) => d.key === key) ?? []);
  const canRemind = (doc: UnifiedDocument) => remind && !(doc.storeId && page.reminderByDoc[doc.storeId]);
  const canHide = (doc: UnifiedDocument) => filing.justMeSwitch(doc)?.checked === false;

  const setReminders = async (docs: UnifiedDocument[], home: Promise<void>) => {
    const saved = await Promise.all(
      docs.map(async (doc) => {
        try {
          const id = doc.storeId ?? (await filing.adopt(doc, { quiet: true }))?.id;
          return id ? await saveDocumentReminder(getClient(), id, doc) : null;
        } catch (e) {
          reportError('Setting a reminder failed:', e);
          return null;
        }
      })
    );
    const count = saved.filter(Boolean).length;
    await home;
    if (count < docs.length) appToast.error(docs.length === 1 ? "Couldn't set that reminder" : "Couldn't set every reminder");
    else {
      jump(docs);
      const { expiryDate } = docs[0];
      const day = expiryDate ? ` for ${formatDate(new Date(`${reminderLeadDate(expiryDate)}T00:00:00`), { day: 'numeric', month: 'short' })}` : '';
      appToast.message(count === 1 ? `Reminder set${day}` : `${count} reminders set`);
    }
    if (count > 0) await page.load().catch((e: unknown) => reportError('Documents load failed:', e));
  };

  const hide = async (docs: UnifiedDocument[], home: Promise<void>) => {
    // A refusal says why itself.
    const hidden = await Promise.all(docs.map((doc) => filing.justMeSwitch(doc)?.onChange(true) ?? false));
    const done = docs.filter((_, i) => hidden[i]);
    await home;
    if (done.length === 0) return;
    jump(done);
    appToast.message(done.length === 1 ? 'Only you can see it' : `Only you can see these ${documentCountLabel(done.length)}`);
  };

  return {
    offer: (keys) => {
      const docs = docsOf(keys);
      if (docs.length === 0) return [];
      return [...(docs.length === 1 ? (['share'] as const) : []), ...(docs.some(canRemind) ? (['remind'] as const) : []), ...(docs.some(canHide) ? (['justMe'] as const) : []), 'bin'];
    },
    run: (keys, action, home) => {
      const docs = docsOf(keys);
      if (docs.length === 0) return;
      endSelectFor(filing.select, keys);
      if (action === 'bin') filing.binWithUndo(docs, home);
      else if (action === 'remind') void setReminders(docs.filter(canRemind), home);
      else if (action === 'justMe') void hide(docs.filter(canHide), home);
      else
        void home.then(() => {
          jump(docs);
          share(docs[0]);
        });
    },
    jumping,
  };
}
