'use client';

// FLUX-121: edit a stored document's full metadata (name, category, expiry,
// tags) — the post-upload counterpart to the FLUX-114 capture details step.
// FLUX-150: persists via the `documents$` Legend store's patchRow instead of
// a direct Supabase update, so edits apply offline and sync on reconnect.
// Store rows only; legacy files are open-only and never reach this modal.
// FLUX-234: migrated off the plain Dialog onto the shared ItemFormSheet
// (Quick/Details split), opened from the row's hold-to-actions sheet.

import { createClient } from '@/lib/supabase/client';
import {
  DOC_TYPE_PICKER_OPTIONS,
  docTypeLabel,
  type UnifiedDocument,
} from '@/lib/documents';
import { documents$, useDocumentForm, EXPIRY_CATEGORIES, storedDocumentOf } from '@homeup/core';
import { type CostItem, type DocType, type Document, type DocumentLink } from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow, DetailsDisclosure } from '@/components/ui/item-form-sheet';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { TagInput } from '@/components/ui/tag-input';
import { MetadataSubForm } from '@/components/documents/metadata-subform';
import { X } from "@/components/ui/icons";
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet header wears the section's identity tile.
const DOCUMENTS_SECTION = { id: 'documents', Icon: sectionIconFor('documents') };

/** Open the native date picker on click — the indicator alone is unreliable in dark mode. */
function openDatePicker(e: React.MouseEvent<HTMLInputElement>) {
  try { e.currentTarget.showPicker?.(); } catch { /* not supported — fall back to the indicator */ }
}

interface DocumentEditModalProps {
  doc: UnifiedDocument;
  docLinks: DocumentLink[];
  costItems: CostItem[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function DocumentEditModal({ doc, docLinks, costItems, onClose, onSaved }: DocumentEditModalProps) {
  const { form, set, hasDetails, tagSuggestions, showCosts, linkedCosts, costOptions, linkCost, unlinkCost, detailsCount, saving, error, canSubmit, submit } =
    useDocumentForm({ open: true, doc: storedDocumentOf(doc), docLinks, costItems, getClient: createClient, onSaved, onClose });

  return (
    <ItemFormSheet
      section={DOCUMENTS_SECTION}
      isOpen
      onClose={onClose}
      title="Edit document"
      previewContent={
        // E1: the section tile already leads, so no second glyph; the
        // title and one caption of facts (the type).
        <>
          <span className="min-w-0 flex-1 truncate font-heading text-base font-semibold text-foreground">
            {form.name || doc.filename}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">{docTypeLabel(form.docType)}</span>
        </>
      }
      onSubmit={submit}
      canSubmit={canSubmit}
      saving={saving}
    >
      <FormSection>
        <FieldRow label="Name" htmlFor="doc-edit-name">
          <input
            id="doc-edit-name"
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
          />
        </FieldRow>

        <FieldRow label="Category">
          <SearchablePicker
            options={DOC_TYPE_PICKER_OPTIONS}
            value={form.docType}
            onChange={(v) => set({ docType: v as DocType })}
            placeholder="Choose a category…"
            searchPlaceholder="Search categories…"
            ariaLabel="Document category"
          />
        </FieldRow>

        <FieldRow
          label="Expiry date"
          htmlFor="doc-edit-expiry"
          action={
            EXPIRY_CATEGORIES.has(form.docType)
              // A hint, not a state: no warning hue (H2).
              ? <span className="text-xs text-muted-foreground">Recommended</span>
              : <span className="text-xs text-muted-foreground">Optional</span>
          }
        >
          <input
            id="doc-edit-expiry"
            type="date"
            value={form.expiry}
            onChange={(e) => set({ expiry: e.target.value })}
            onClick={openDatePicker}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
          />
        </FieldRow>
      </FormSection>

      <DetailsDisclosure count={detailsCount}>
        <FormSection>
          {/* Per-category sub-fields (FLUX-133) */}
          {hasDetails && (
            <MetadataSubForm docType={form.docType} value={form.metadata} onChange={(metadata) => set({ metadata })} />
          )}

          <FieldRow label="Tags">
            <TagInput tags={form.tags} onChange={(tags) => set({ tags })} suggestions={tagSuggestions} />
          </FieldRow>

          {/* Linked costs (#1) — store rows only */}
          {showCosts && (
            <FieldRow label="Linked costs">
              <div className="flex flex-wrap items-center gap-1.5">
                {linkedCosts.map(({ id, name }) => (
                    // Neutral: the chip is a value in this form, and only its
                    // remove button is a control (H2).
                    <span key={id} className="inline-flex items-center gap-0.5 rounded-full bg-muted py-1 pl-2.5 pr-1 text-xs font-medium text-foreground">
                      {name}
                      <button type="button" onClick={() => unlinkCost(id)} aria-label={`Unlink ${name}`} className="-my-1 rounded-full p-1 text-muted-foreground hover:text-destructive">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                ))}
              </div>
              {costOptions.length > 0 && (
                <div className="mt-1.5">
                  <SearchablePicker
                    options={costOptions}
                    value={null}
                    onChange={linkCost}
                    placeholder="Link a cost…"
                    searchPlaceholder="Search cost items…"
                    emptyText="No cost items"
                    recentCount={3}
                    ariaLabel="Link a cost item"
                  />
                </div>
              )}
            </FieldRow>
          )}
        </FormSection>
      </DetailsDisclosure>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </ItemFormSheet>
  );
}
