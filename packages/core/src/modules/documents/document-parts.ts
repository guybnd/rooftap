// What the web and phone screens of Documents share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { DocumentEntityType, DocType } from '../../types';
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
};

export const FILES_ROW_ITEM_WORD: Partial<Record<DocumentEntityType, string>> = {
  household_task: "to-do",
  insurance_policy: "policy",
  place: "place",
  car: "car",
};

export interface MetadataSubFormProps {
  docType: DocType;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

/** A file that draws as a picture, by its name. */
export const isImageFilename = (filename: string) => /\.(jpe?g|png|webp|gif)$/i.test(filename);
export const isPdfFilename = (filename: string) => /\.pdf$/i.test(filename);
