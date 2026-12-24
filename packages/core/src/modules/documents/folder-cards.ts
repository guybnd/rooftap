// What the folder cards at the top of Documents show (HOUP-1128, Guy's pick C
// of Dec 23 2026), once for the phone and the web page: which cards, in which
// order, and what each one says. HOUP-1137 (extra 5): a folder whose next file
// expires soon says so in place of its count, and wears a bell, unless its
// switch is off.
import { dueDayLabel, daysUntilISO } from '../../date-utils';
import type { DocumentFolder } from '../../types';
import type { RowMenu } from '../../row-actions';
import { documentCountLabel, folderContentsLabel, MY_FILES_VIEW } from './document-folders';
import type { UnifiedDocument } from './documents';
import { folderFace, type FolderFace } from './folder-look';

/** Cards on the page before "Show all" ("What if I have more folders?", 2026-12-23). */
export const FOLDER_CARDS_SHOWN = 8;

/** A folder says what expires in it this many days ahead. */
export const FOLDER_EXPIRY_DAYS = 60;

export interface FolderCardFacts extends FolderFace {
  /** The folder's id, or MY_FILES_VIEW. */
  id: string;
  name: string;
  /** What it holds: "4 documents". With `expires`, the name of the file that does. */
  line: string;
  /** The day that file expires, as a row says it: "Tomorrow", "14 Jan". */
  expires?: string;
  /** Something is in it, so its picture shows paper. */
  filled: boolean;
  /** What a screen reader hears instead of "<name>, folder, <line>". */
  label?: string;
}

export interface FolderCardsInput {
  /** The folders of the open level, in order. */
  shown: readonly DocumentFolder[];
  folders: DocumentFolder[];
  documents: Pick<UnifiedDocument, 'folderId' | 'title' | 'filename' | 'expiryDate'>[];
  /** Your own Just me files when "My files" leads the cards, else 0 (HOUP-851). */
  myFiles: number;
  /** The day it is, for what expires soon: useToday() where the cards are drawn, so they turn at midnight. */
  today: string;
}

/** For each folder, the next file in it or under it that expires, if that is soon. One pass over the files, whatever the number of folders. */
function nextToExpire(folders: readonly DocumentFolder[], documents: FolderCardsInput['documents'], today: string): Map<string, { title: string; date: string }> {
  const next = new Map<string, { title: string; date: string }>();
  const parents = new Map(folders.map((f) => [f.id, f.parent_id]));
  for (const { folderId, title, filename, expiryDate } of documents) {
    if (!folderId || !expiryDate) continue;
    const date = expiryDate.slice(0, 10);
    const days = daysUntilISO(date, today);
    if (days < 0 || days > FOLDER_EXPIRY_DAYS) continue;
    const seen = new Set<string>();
    for (let id: string | null | undefined = folderId; id && !seen.has(id); id = parents.get(id)) {
      seen.add(id);
      const now = next.get(id);
      if (!now || date < now.date) next.set(id, { title: title || filename, date });
    }
  }
  return next;
}

export function folderCards({ shown, folders, documents, myFiles, today }: FolderCardsInput): FolderCardFacts[] {
  const next = nextToExpire(folders, documents, today);
  const cards = shown.map((folder): FolderCardFacts => {
    const line = folderContentsLabel(folders, documents, folder.id);
    const card = { id: folder.id, name: folder.name, line, filled: line !== 'Empty', ...folderFace(folder) };
    // Missing on an older server: on, as the column's default.
    const soon = folder.shows_expiry === false ? undefined : next.get(folder.id);
    if (!soon) return card;
    const expires = dueDayLabel(soon.date, today);
    return { ...card, line: soon.title, expires, label: `${folder.name}, folder, ${line}, ${soon.title} expires ${expires}` };
  });
  if (myFiles === 0) return cards;
  const line = documentCountLabel(myFiles);
  return [{ id: MY_FILES_VIEW, name: 'My files', line, filled: true, icon: 'lock', colour: 'lavender', label: `My files, only you can see them, ${line}` }, ...cards];
}

/** The card's second line as one value, so that it rolls as one when files land. */
export const folderCardLine = (card: Pick<FolderCardFacts, 'line' | 'expires'>): string => (card.expires ? `${card.line}\n${card.expires}` : card.line);
/** That value as it is drawn: the words, which may be cut short, and the day, which never is. */
export function folderCardLineParts(line: string): { words: string; day: string | null } {
  const [words, day] = line.split('\n');
  return { words, day: day ? ` · ${day}` : null };
}

/** The bell on a folder's picture: its size and place, and its ring (extra 5's mock): two swings that die down, with a rest between. */
export const FOLDER_BELL = { size: 23, right: -7, top: -2, line: 2, glyph: 12, swingMs: 420, restMs: 350, swings: 2 } as const;
/** How far the bell leans, in degrees, at `p` of one swing. */
export function folderBellTilt(p: number): number {
  'worklet';
  return Math.sin(p * 18) * 14 * (1 - p);
}

const rung = new Set<string>();
/** Whether this folder's bell should ring now: once for each date since the app started, so a list that scrolls or opens again stays still. */
export function ringsFolderBell(id: string, expires: string): boolean {
  const key = `${id} ${expires}`;
  if (rung.has(key)) return false;
  rung.add(key);
  return true;
}

/** The cards on the page now, and how many a "Show all" row stands for (0: no row). A card to `keep`, like the folder someone just made, is never behind that row: it opens instead. */
export function cappedCards<T>(cards: readonly T[], all: boolean, { most = FOLDER_CARDS_SHOWN, keep }: { most?: number; keep?: (card: T) => boolean } = {}): { cards: readonly T[]; total: number } {
  // One more card takes the place of the row that would hide it.
  if (all || cards.length <= most + 1 || (keep && cards.slice(most).some(keep))) return { cards, total: 0 };
  return { cards: cards.slice(0, most), total: cards.length };
}

/** A folder's own menu: a hold or the more button on the phone, a right-click on the web. */
export function folderRowMenu(folder: Pick<DocumentFolder, 'name'>, run: { open?: () => void; edit: () => void; move: () => void; remove: () => void }): RowMenu {
  return {
    title: folder.name,
    kind: 'Folder',
    actions: [
      ...(run.open ? [{ id: 'open', label: 'Open', group: 'open' as const, icon: 'open' as const, run: run.open }] : []),
      { id: 'move', label: 'Move to folder', group: 'set', icon: 'move', run: run.move },
      { id: 'edit', label: 'Edit folder', group: 'edit', icon: 'edit', run: run.edit },
      { id: 'delete', label: 'Delete folder', group: 'danger', icon: 'delete', danger: true, run: run.remove },
    ],
  };
}
