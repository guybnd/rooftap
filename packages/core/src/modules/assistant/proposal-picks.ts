// Picking from a proposal: the card lists each change (and each entry of a
// change that adds a list, such as three gift ideas) with a tick, so the
// person can leave some out or fix an entry's name before saying yes. The apps build
// the rows from proposalChoices; the server applies what was kept with
// applyProposalPicks, so both read the same keys.
import type { AssistantScope } from './home-assistant';
import { describeProposal, documentChangeRow } from './assistant-api';

/** One row on the card. */
export interface ProposalChoice {
  /** `2` for the third change, `2.1` for the second entry of its list. */
  key: string;
  module: AssistantScope;
  /** For an entry of a list: the summary of the change it belongs to, shown once above its entries. */
  group: string | null;
  /** What the row shows: the change's summary, or the entry's own name. */
  label: string;
  /** The entry's name, which the person can edit; null for a whole change. */
  text: string | null;
  /** For a file of a tidy: what else changes, under its name, and the type its tile shows. */
  file: { detail: string; docType: string | null } | null;
}

/** A kept row, with the entry's new name when the person changed it. */
export interface ProposalPick {
  key: string;
  text?: string;
}

interface ProposalLike {
  tool: string;
  /** A module id or the Home Assistant scope; stored proposals keep it as a plain string. */
  module: string;
  args: Record<string, unknown>;
  summary?: string;
}

const isEntry = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

/** The files a change tidies. Each is a row of its own, also when there is one or its name stays. */
function tidiedFiles({ tool, args }: ProposalLike): Record<string, unknown>[] | null {
  const files = tool === 'update_documents' && Array.isArray(args.documents) ? args.documents : [];
  return files.length > 0 && files.every(isEntry) ? files : null;
}

/** The argument that holds a list of named entries: two or more of them, or the files of a tidy. */
function entryList(item: ProposalLike): { field: string; entries: Record<string, unknown>[] } | null {
  const files = tidiedFiles(item);
  if (files) return { field: 'documents', entries: files };
  const { args } = item;
  for (const [field, value] of Object.entries(args)) {
    if (!Array.isArray(value) || value.length < 2) continue;
    if (value.every((v) => isEntry(v) && typeof v.title === 'string')) {
      return { field, entries: value };
    }
  }
  return null;
}

const summaryOf = (item: ProposalLike) => item.summary ?? describeProposal(item.tool, item.module as AssistantScope, item.args);

function fileChoice(item: ProposalLike, key: string, file: Record<string, unknown>): ProposalChoice {
  const { name, detail, docType } = documentChangeRow(file);
  return { key, module: item.module as AssistantScope, group: null, label: name, text: name, file: { detail, docType } };
}

/** A change as one row, or a row per file when it tidies files. */
function changeChoices(item: ProposalLike, i: number): ProposalChoice[] {
  const files = tidiedFiles(item);
  if (files) return files.map((f, j) => fileChoice(item, `${i}.${j}`, f));
  return [{ key: String(i), module: item.module as AssistantScope, group: null, label: summaryOf(item), text: null, file: null }];
}

/** The rows of a card that is answered. */
export function settledChoices(items: ProposalLike[]): ProposalChoice[] {
  return items.flatMap(changeChoices);
}

/** The rows of a card that waits for an answer: a list's entries are rows too, so each can be left out. */
export function proposalChoices(items: ProposalLike[]): ProposalChoice[] {
  return items.flatMap((item, i): ProposalChoice[] => {
    // A file's row says all of its change, so no line above repeats it.
    const list = tidiedFiles(item) ? null : entryList(item);
    if (!list) return changeChoices(item, i);
    const group = summaryOf(item);
    return list.entries.map((e, j) => {
      const name = e.title as string;
      return { key: `${i}.${j}`, module: item.module as AssistantScope, group, label: name, text: name, file: null };
    });
  });
}

/**
 * The changes to make: only the kept rows, with any new names written into
 * their arguments. A change whose list loses every entry is left out, and the
 * summary of a changed one is written again from its new arguments.
 */
export function applyProposalPicks<T extends ProposalLike>(items: T[], picks: ProposalPick[]): T[] {
  const kept = new Map(picks.map((p) => [p.key, p.text?.trim()]));
  return items.flatMap((item, i) => {
    const list = entryList(item);
    let args = item.args;
    if (list) {
      const entries = list.entries.flatMap((e, j) => {
        const key = `${i}.${j}`;
        if (!kept.has(key)) return [];
        const text = kept.get(key);
        return [text ? { ...e, title: text } : e];
      });
      if (entries.length === 0) return [];
      const same = entries.length === list.entries.length && entries.every((e, j) => e === list.entries[j]);
      if (!same) args = { ...args, [list.field]: entries };
    } else if (!kept.has(String(i))) {
      return [];
    }
    if (args === item.args) return [item];
    return [{ ...item, args, summary: describeProposal(item.tool, item.module as AssistantScope, args) }];
  });
}
