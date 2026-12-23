'use client';

// The document sheet's logic, for both apps' sheets: a file's name, category,
// expiry, tags and details, and the bills it is linked to. Save writes only
// what was changed here, so another person's edit made in the meantime stays.

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CostItem, Document, DocumentLink, DocType } from '../../types';
import { useStoreHelpers } from '../../data/create-group-store';
import { documents$ } from '../../data/stores/documents-store';
import { readableRows } from '../../data/use-rows';
import { useItemForm } from '../../hooks/use-item-form';
import { useModules } from '../../modules-store';
import { syncDocumentReminder } from '../../reminders';
import { costItemsToOptions } from '../costs/cost-items';
import { CATEGORY_FIELDS } from './document-fields';
import { documentEditPatch, linkDocument, listDocumentTags, unlinkDocument } from './documents';

/** The stored file a sheet edits. An old file that the store does not hold can't be edited. */
export type EditableDocument = Pick<Document, 'id' | 'group_id' | 'title' | 'filename' | 'doc_type' | 'tags' | 'expiry_date' | 'metadata'>;

const costLinksOf = (links: readonly DocumentLink[]) => links.filter((l) => l.entity_type === 'cost_item');

export function useDocumentForm({
  open,
  doc,
  docLinks,
  costItems,
  groupTags,
  getClient,
  onSaved,
  onClose,
}: {
  open: boolean;
  doc: EditableDocument | null;
  docLinks: readonly DocumentLink[];
  costItems: readonly CostItem[];
  /** The household's tags, for the suggestions. Left out, the sheet reads them itself. */
  groupTags?: string[];
  getClient: () => SupabaseClient;
  onSaved: () => Promise<void> | void;
  onClose: () => void;
}) {
  const store$ = documents$(doc?.group_id ?? null);
  const { patchRow } = useStoreHelpers(store$, null);
  // Linking a document to bills needs Documents and Costs (module-features.ts).
  const showCosts = useModules().feature('documents.costs');
  const { form, set, update } = useItemForm(open, () => ({
    // The file as the form copied it: what Save compares with.
    opened: doc,
    name: doc?.title ?? doc?.filename ?? '',
    docType: doc?.doc_type ?? ('other' as DocType),
    expiry: doc?.expiry_date ?? '',
    tags: doc?.tags ?? [],
    metadata: doc?.metadata ?? ({} as Record<string, unknown>),
    // Links wait for Save like every other field.
    costIds: costLinksOf(docLinks).map((l) => l.entity_id),
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [readTags, setReadTags] = useState<string[]>([]);
  const readFor = open && !groupTags ? doc?.group_id : undefined;
  useEffect(() => {
    if (!readFor) return;
    let live = true;
    void (async () => listDocumentTags(getClient(), readFor))()
      .then((tags) => live && setReadTags(tags))
      .catch(() => {
        // No suggestions: tags can still be typed.
      });
    return () => {
      live = false;
    };
    // `getClient` only fetches the app's one client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readFor]);

  const canSubmit = !!form.name.trim();
  const submit = async () => {
    if (!doc || saving || !canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const now = readableRows<Document>(store$.peek()).find((d) => d.id === doc.id) ?? doc;
      const patch = documentEditPatch(form.opened ?? doc, now, {
        title: form.name,
        docType: form.docType,
        tags: form.tags,
        expiryDate: form.expiry || null,
        metadata: form.metadata,
      });
      const saved = { ...now, ...patch };
      if (Object.keys(patch).length > 0) patchRow(doc.id, patch);

      const client = getClient();
      if (showCosts) {
        const before = costLinksOf(docLinks);
        for (const id of form.costIds.filter((c) => !before.some((l) => l.entity_id === c))) {
          await linkDocument({ supabase: client, documentId: doc.id, groupId: doc.group_id, entityType: 'cost_item', entityId: id });
        }
        for (const link of before.filter((l) => !form.costIds.includes(l.entity_id))) await unlinkDocument(client, link);
      }
      // The expiry reminder follows the date and the name.
      const opened = form.opened ?? doc;
      await syncDocumentReminder(client, {
        id: doc.id,
        groupId: doc.group_id,
        name: saved.title || doc.filename,
        expiryDate: saved.expiry_date,
        // The file as the form opened, so a retry still sees the change.
        was: { name: opened.title || opened.filename, expiryDate: opened.expiry_date ?? null },
      });
      await onSaved();
      onClose();
    } catch {
      setError('Could not save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const hasDetails = !!CATEGORY_FIELDS[form.docType];
  return {
    form,
    set,
    /** This category has fields of its own. */
    hasDetails,
    tagSuggestions: groupTags ?? readTags,
    showCosts,
    linkedCosts: form.costIds.map((id) => ({ id, name: costItems.find((c) => c.id === id)?.name ?? 'Cost item' })),
    costOptions: costItemsToOptions(costItems.filter((c) => !form.costIds.includes(c.id))),
    linkCost: (id: string) => update((f) => (f.costIds.includes(id) ? f : { ...f, costIds: [...f.costIds, id] })),
    unlinkCost: (id: string) => update((f) => ({ ...f, costIds: f.costIds.filter((c) => c !== id) })),
    /** The category's fields, tags, linked costs. */
    detailsCount: (hasDetails ? 1 : 0) + 1 + (showCosts ? 1 : 0),
    saving,
    error,
    canSubmit,
    submit: () => void submit(),
  };
}
