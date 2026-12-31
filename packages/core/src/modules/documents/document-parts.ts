// What the web and phone screens of Documents share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import { daysBetweenISO } from '../../date-utils';
import type { DocumentEntityType, DocType } from '../../types';
import type { RowMenu } from '../../row-actions';
import type { ModuleFeatureId } from '../../module-features';

/** A document or folder being filed, with where it sits now and its name. */
export type DocumentMoveTarget = { kind: 'document' | 'folder'; id: string; from: string | null; name: string };

export interface EntityPhotoThumbnailProps {
  entityType: DocumentEntityType;
  entityId: string;
  label?: string;
}

export const FILES_ROW_FEATURE: Partial<Record<DocumentEntityType, ModuleFeatureId>> = {
  household_task: "documents.tasks",
  insurance_policy: "documents.insurance",
  place: "places.documents",
  car: "cars.documents",
  health_check: "health.documents",
};

/** A linked file that runs out soon, in words: "runs out in 6 weeks". Null when it has no end or it is far off. */
export function fileRunsOut(expiryISO: string | null | undefined, todayISO: string): string | null {
  if (!expiryISO) return null;
  const days = daysBetweenISO(todayISO, expiryISO);
  if (days < 0) return 'ran out';
  if (days === 0) return 'runs out today';
  if (days >= 84) return null;
  return days < 14 ? `runs out in ${days} ${days === 1 ? 'day' : 'days'}` : `runs out in ${Math.round(days / 7)} weeks`;
}

/** The menu of a linked file in a box: open it, or take it off the item. */
export function linkedFileMenu(name: string, removeLabel: string | undefined, onOpen: () => void, onRemove?: () => void): RowMenu {
  return {
    title: name,
    kind: 'File',
    actions: [
      { id: 'open', label: 'Open', group: 'open', icon: 'open', run: onOpen },
      onRemove && { id: 'remove', label: removeLabel ?? 'Remove', group: 'danger', icon: 'delete', run: onRemove },
    ],
  };
}

export const FILES_ROW_ITEM_WORD: Partial<Record<DocumentEntityType, string>> = {
  household_task: "to-do",
  insurance_policy: "policy",
  place: "place",
  car: "car",
  health_check: "check",
};

export interface MetadataSubFormProps {
  docType: DocType;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

/** A file that draws as a picture, by its name. */
export const isImageFilename = (filename: string) => /\.(jpe?g|png|webp|gif)$/i.test(filename);
export const isPdfFilename = (filename: string) => /\.pdf$/i.test(filename);
