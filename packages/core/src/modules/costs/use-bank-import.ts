'use client';

// Bank statement import (connector 'csv-bank'): the state behind the
// Settings > Connectors > Bank statement panel on both apps. Each app picks
// the file its own way and hands over the name and text; this reads it,
// holds the draft the person checks (account name, joint, flipped signs),
// sends it, and keeps the list of imported accounts and the sharing choice.

import { useCallback, useMemo, useState } from 'react';
import {
  CSV_READING,
  accountNameFromFile,
  csvDateSpan,
  csvLooksFlipped,
  csvTransactions,
  flipCsvAmounts,
  guessCsvMapping,
  parseCsv,
  type BankImportApi,
  type BankImportStatus,
  type CsvDateOrder,
  type CsvReadResult,
  type CsvTransaction,
} from './bank-csv';
import type { BankShareMode } from './up-bank';
import { appToast } from '../../app-toast';
import { SAVE_REFUSED, useServerSetting } from '../../data/use-server-setting';
import { compareStrings } from '../../sort';

/** The sharing choices for imported accounts, in the panel's order. */
export const BANK_IMPORT_SHARE_CHOICES: readonly { mode: BankShareMode; title: string; description: string }[] = [
  { mode: 'joint', title: 'Share joint accounts', description: 'The household sees the accounts you mark as joint. Your own stay under Mine.' },
  { mode: 'all', title: 'Share everything', description: 'The household sees every account you import.' },
  { mode: 'none', title: 'Keep it to myself', description: 'Only you see what you import.' },
];

export const BANK_IMPORT_HELP =
  "Export a CSV statement from your bank's website and pick it here. Rooftap reads it on this device, shows what it found, then saves the payments. Import a newer statement any time, and Rooftap skips the payments it already has.";

export interface BankImportDraft {
  fileName: string;
  /** The file's cells, to read again with the other date order. */
  rows: string[][];
  read: CsvReadResult;
  accountName: string;
  joint: boolean;
  /** Money out shows as positive in the file, so every sign is turned around. */
  flipped: boolean;
}

export interface BankImportPreview {
  transactions: CsvTransaction[];
  count: number;
  span: { from: string; to: string } | null;
  /** The newest few, for the person to check the columns were read right. */
  sample: CsvTransaction[];
  outCents: number;
  inCents: number;
}

/** What a draft would import, signs turned around when flipped. */
export function bankImportPreview(draft: BankImportDraft): BankImportPreview {
  const transactions = draft.flipped ? flipCsvAmounts(draft.read.transactions) : draft.read.transactions;
  let outCents = 0;
  let inCents = 0;
  for (const t of transactions) {
    if (t.amountCents < 0) outCents -= t.amountCents;
    else inCents += t.amountCents;
  }
  return {
    transactions,
    count: transactions.length,
    span: csvDateSpan(transactions),
    sample: [...transactions].sort((a, b) => compareStrings(b.date, a.date)).slice(0, 3),
    outCents,
    inCents,
  };
}

/** The draft with its dates read in the order the person picked. */
export function withCsvDateOrder(draft: BankImportDraft, dateOrder: CsvDateOrder): BankImportDraft {
  return { ...draft, read: csvTransactions(draft.rows, { ...draft.read.mapping, dateOrder }) };
}

/** The switch both apps show when a file's dates can be read either way. */
export const CSV_DATE_ORDER_SWITCH = {
  title: 'Dates start with the month',
  description: 'The dates in this file could be read either way. Change this if the dates above look wrong.',
} as const;

export function useBankImport(api: BankImportApi, { enabled }: { enabled: boolean }) {
  const { value: status, busy, error, setError, change: changeStatus, run, replace } = useServerSetting<BankImportStatus>(api.status, { enabled });
  const [draft, setDraft] = useState<BankImportDraft | null>(null);

  /** Reads a picked file. False (with an error) when its columns can't be worked out. */
  const open = useCallback((fileName: string, text: string): boolean => {
    setError(null);
    const rows = parseCsv(text);
    const mapping = guessCsvMapping(rows);
    const read = mapping && csvTransactions(rows, mapping);
    if (!read || !read.transactions.length) {
      setDraft(null);
      setError("Rooftap couldn't find dates, descriptions and amounts in that file. Export it from your bank as CSV and try again.");
      return false;
    }
    setDraft({ fileName, rows, read, accountName: accountNameFromFile(fileName), joint: false, flipped: csvLooksFlipped(read.transactions) });
    return true;
  }, [setError]);

  const change = useCallback((patch: Partial<Pick<BankImportDraft, 'accountName' | 'joint' | 'flipped'>>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
  }, []);

  const setMonthFirst = useCallback((on: boolean) => setDraft((d) => (d ? withCsvDateOrder(d, on ? 'mdy' : 'dmy') : d)), []);

  /** Picks an account already imported, so a newer statement adds to it. */
  const intoAccount = useCallback(
    (id: string) => {
      const account = status?.accounts.find((a) => a.id === id);
      if (account) change({ accountName: account.name, joint: account.joint });
    },
    [status, change],
  );

  const preview = useMemo(() => (draft ? bankImportPreview(draft) : null), [draft]);

  const send = async () => {
    if (!draft || !preview) return;
    await run(
      async () => {
        const result = await api.importFile({ accountName: draft.accountName.trim(), joint: draft.joint, transactions: preview.transactions, reading: CSV_READING });
        replace(result.status);
        setDraft(null);
        appToast.success(
          result.existing
            ? `Imported ${result.added} new ${result.added === 1 ? 'payment' : 'payments'}. ${result.existing} ${result.existing === 1 ? 'was' : 'were'} already there.`
            : `Imported ${result.added} ${result.added === 1 ? 'payment' : 'payments'}.`,
        );
      },
      { failed: "Couldn't import that file.", show: 'inline' },
    );
  };

  const remove = (id: string) =>
    run(
      async () => {
        replace(await api.remove(id));
        appToast.success('Account and its payments removed.');
      },
      { failed: "Couldn't remove that account.", show: 'inline' },
    );

  const save = (patch: { shareMode?: BankShareMode; autoCosts?: boolean }) =>
    changeStatus((s) => ({ ...s, ...patch }), () => api.save(patch), { failed: SAVE_REFUSED, show: 'inline' });

  return {
    status,
    draft,
    preview,
    busy: busy !== null,
    error,
    open,
    change,
    setMonthFirst,
    intoAccount,
    cancel: () => {
      setDraft(null);
      setError(null);
    },
    send,
    remove,
    setShareMode: (shareMode: BankShareMode) => save({ shareMode }),
    setAutoCosts: (autoCosts: boolean) => save({ autoCosts }),
  };
}

export type BankImportState = ReturnType<typeof useBankImport>;
