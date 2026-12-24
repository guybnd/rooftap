// A file's own menu, once for the phone (a hold, or the more button) and the
// web (a right-click). Each app passes what it can do; what it leaves out is
// not in the menu. The shared row menu (row-actions.ts) puts it in order.
import type { RowMenu } from '../../row-actions';
import type { DocType, DocumentFolder } from '../../types';
import type { UnifiedDocument } from './documents';
import { typeFolder } from './file-guess';
import type { FolderIcon } from './folder-glyphs';
import { folderFace } from './folder-look';
import { documentName } from './use-document-actions';

export interface DocumentRowRuns {
  /** Suggestions nobody answered yet (useFileSuggestions). */
  suggested?: { label: string; open: () => void } | null;
  preview: () => void;
  /** The folder that suits the file, one tap away. */
  likely?: { name: string; move: () => void } | null;
  openReminder?: (() => void) | null;
  setReminder?: (() => void) | null;
  move?: (() => void) | null;
  addToCalendar?: (() => void) | null;
  share?: (() => void) | null;
  select?: (() => void) | null;
  /** Pins it to the top of Documents, or takes it off (HOUP-1138). */
  pin?: { pinned: boolean; toggle: () => void } | null;
  /** Opens the Tidy sheet; left out where the server can't. */
  tidy?: (() => void) | null;
  edit: () => void;
  remove: () => void;
  /** Something is already happening to this file. */
  busy?: boolean;
}

export const pinLabel = (pinned: boolean) => (pinned ? 'Unpin' : 'Pin to the top');

export function documentRowMenu(doc: Pick<UnifiedDocument, 'title' | 'filename'>, run: DocumentRowRuns): RowMenu {
  return {
    title: documentName(doc),
    kind: 'Document',
    actions: [
      !!run.suggested && { id: 'suggestions', label: run.suggested.label, group: 'open', icon: 'open', run: run.suggested.open },
      !!run.likely && { id: 'move-likely', label: `Move to ${run.likely.name}`, group: 'open', icon: 'move', run: run.likely.move },
      { id: 'preview', label: 'Preview', group: 'open', icon: 'open', run: run.preview },
      !!run.openReminder && { id: 'reminder', label: 'Open reminder', group: 'open', icon: 'due', run: run.openReminder },
      !!run.setReminder && { id: 'remind', label: 'Set reminder', group: 'set', icon: 'due', run: run.setReminder },
      !!run.move && { id: 'move', label: 'Move to folder', group: 'set', icon: 'move', run: run.move },
      !!run.pin && { id: 'pin', label: pinLabel(run.pin.pinned), group: 'set', icon: 'pin', run: run.pin.toggle },
      !!run.addToCalendar && { id: 'calendar', label: 'Add to calendar', group: 'set', icon: 'calendar', run: run.addToCalendar },
      !!run.share && { id: 'share', label: 'Share', group: 'share', icon: 'share', run: run.share },
      !!run.select && { id: 'select', label: 'Select', group: 'edit', icon: 'select', run: run.select },
      !!run.tidy && { id: 'tidy', label: 'Tidy', group: 'set', icon: 'tidy', run: run.tidy },
      { id: 'edit', label: 'Edit details', group: 'edit', icon: 'edit', run: run.edit },
      { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', danger: true, disabled: run.busy, run: run.remove },
    ],
  };
}

/** The pictures of a folder that suits each type of file, the best first. */
const TYPE_ICONS: Readonly<Record<string, readonly FolderIcon[]>> = {
  invoice: ['receipt', 'money'],
  receipt: ['receipt', 'money'],
  bill: ['receipt', 'money'],
  warranty: ['warranty'],
  manual: ['warranty', 'tools'],
  appliance_manual: ['warranty', 'tools'],
  photo: ['photo'],
  id_personal: ['id'],
  insurance: ['insurance'],
  lease_contract: ['home', 'key'],
  contract: ['key', 'home'],
  tax_financial: ['tax', 'money'],
  medical: ['health'],
  vehicle: ['car'],
};

/**
 * The folder a file most likely goes to: one named after its type, else one
 * whose picture suits it, else the one that holds the most files of its type.
 * Never the folder it is in. Null when nothing says.
 */
export function likelyFolder(
  doc: Pick<UnifiedDocument, 'docType' | 'folderId'>,
  folders: readonly DocumentFolder[],
  documents: readonly Pick<UnifiedDocument, 'docType' | 'folderId'>[]
): string | null {
  const type = doc.docType as DocType;
  const others = folders.filter((f) => f.id !== doc.folderId);
  const named = typeFolder(type, others);
  if (named) return named;
  for (const icon of TYPE_ICONS[type] ?? []) {
    const suits = others.find((f) => folderFace(f).icon === icon);
    if (suits) return suits.id;
  }
  if (type === 'other') return null;
  const held = new Map<string, number>();
  for (const d of documents) if (d.docType === type && d.folderId) held.set(d.folderId, (held.get(d.folderId) ?? 0) + 1);
  let best: string | null = null;
  for (const f of others) if ((held.get(f.id) ?? 0) > (best ? (held.get(best) ?? 0) : 0)) best = f.id;
  return best;
}
