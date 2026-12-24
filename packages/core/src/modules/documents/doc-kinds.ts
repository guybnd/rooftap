// Document types and tags as plain values, with no store behind them, so
// server code (the file reader, HOUP-1054) can use them without reaching the
// synced stores. documents.ts re-exports them.

import type { DocType } from '../../types';
import { formatDate } from '../../locale';

/** A file's day in full: "14 Jan 2027" the way this device writes it. */
export function documentDay(iso: string): string {
  return formatDate(new Date(`${iso.slice(0, 10)}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' });
}

// Canonical label + chip colour for each document category. Single source of
// truth for the capture flow (FLUX-114) and the documents explorer (FLUX-118);
// mirrors the CATEGORY_META pattern in costs.ts. Includes the legacy 'bill'
// doc_type that appears on unified legacy cost_documents rows.
export const DOC_TYPE_META: Record<string, { label: string; color: string }> = {
  invoice: { label: 'Invoice', color: 'bg-blue-900/40 text-blue-300' },
  receipt: { label: 'Receipt', color: 'bg-cyan-900/40 text-cyan-300' },
  warranty: { label: 'Warranty', color: 'bg-emerald-900/40 text-emerald-300' },
  manual: { label: 'Manual', color: 'bg-teal-900/40 text-teal-300' },
  contract: { label: 'Contract', color: 'bg-indigo-900/40 text-indigo-300' },
  photo: { label: 'Photo', color: 'bg-fuchsia-900/40 text-fuchsia-300' },
  id_personal: { label: 'ID / Personal', color: 'bg-rose-900/40 text-rose-300' },
  insurance: { label: 'Insurance', color: 'bg-green-900/40 text-green-300' },
  lease_contract: { label: 'Lease / Contract', color: 'bg-violet-900/40 text-violet-300' },
  tax_financial: { label: 'Tax / Financial', color: 'bg-amber-900/40 text-amber-300' },
  medical: { label: 'Medical', color: 'bg-pink-900/40 text-pink-300' },
  vehicle: { label: 'Vehicle', color: 'bg-orange-900/40 text-orange-300' },
  appliance_manual: { label: 'Appliance manual', color: 'bg-lime-900/40 text-lime-300' },
  bill: { label: 'Bill', color: 'bg-slate-700 text-slate-300' },
  other: { label: 'Other', color: 'bg-slate-700 text-slate-300' },
};

/** Every type a documents row may hold (the table's documents_doc_type_check). 'bill' is only on legacy rows. */
export const DOC_TYPES: readonly DocType[] = [
  'invoice', 'receipt', 'warranty', 'manual', 'contract', 'photo', 'other',
  'id_personal', 'insurance', 'lease_contract', 'tax_financial', 'medical', 'vehicle', 'appliance_manual',
];

/** Categories where an expiry date is worth prompting for (capture + edit). */
export const EXPIRY_CATEGORIES = new Set<DocType>([
  'warranty', 'id_personal', 'insurance', 'vehicle', 'lease_contract',
]);

/** Normalise a tag list: trim, lowercase, drop blanks, de-dupe. */
export function normalizeTags(tags?: string[] | null): string[] {
  if (!tags) return [];
  const seen = new Set<string>();
  for (const t of tags) {
    const tag = t.trim().toLowerCase();
    if (tag) seen.add(tag);
  }
  return [...seen];
}
