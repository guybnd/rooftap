// HOUP-83: native add-details / edit sheet for a stored document. Persists
// via documents$'s patchRow (offline-first, HOUP-73) + core's
// documentEditPatch (only what was changed, as web's edit modal does) and
// keeps the expiry reminder in sync (syncDocumentReminder).
//
// HOUP-230: adopted the shared `ItemFormSheet` shell (preview header +
// Quick/Details split), same as every sibling sheet (tasks/setup/recipes/
// groceries/calendar) — this was the last hand-rolled BottomSheet. Linked
// costs are now editable here too (staged locally and diffed against
// `docLinks` on save, same one-model-commits-together shape as web's edit
// modal at apps/web/src/components/documents/document-edit-modal.tsx:88-105).
// A save error now surfaces inline instead of failing silently.
//
// The caller remounts this on `key={doc?.id ?? 'none'}` (same idiom as
// CostModal) so these initializers alone re-seed the form; no resync effect.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { X } from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  DatePicker,
  DetailsDisclosure,
  FieldRow,
  FormSection,
  Input,
  ItemFormSheet,
  SearchablePicker,
  TagInput,
  withSheetPresence,
} from '@homeup/ui';
import {
  documentEditPatch,
  documents$,
  DOC_TYPE_PICKER_OPTIONS,
  docTypeLabel,
  EXPIRY_CATEGORIES,
  syncDocumentReminder,
  type CostItem,
  type Document,
  type DocType,
  type DocumentLink,
  useDocumentForm,
} from '@homeup/core';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { MetadataSubForm } from './metadata-subform';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet header wears the section's identity tile.
const DOCUMENTS_SECTION = { id: 'documents', Icon: sectionIconFor('documents') };

interface DocumentEditSheetProps {
  open: boolean;
  onClose: () => void;
  /** Store row only — legacy (non-store) documents never open this sheet. */
  doc: Document | null;
  docLinks: DocumentLink[];
  costItems: CostItem[];
  groupTags: string[];
  onSaved: () => void;
}

function DocumentEditSheetView({ open, onClose, doc, docLinks, costItems, groupTags, onSaved }: DocumentEditSheetProps) {
  const { form, set, hasDetails, tagSuggestions, showCosts, linkedCosts, costOptions, linkCost, unlinkCost, detailsCount, saving, error, canSubmit, submit } =
    useDocumentForm({ open, doc, docLinks, costItems, groupTags, getClient: getCurrentSupabaseClient, onSaved, onClose });

  return (
    <ItemFormSheet
      section={DOCUMENTS_SECTION}
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title="Edit document"
      previewContent={
        // E1: the section tile already leads, so no second glyph; the title
        // and one caption of facts (the type). Mirrors web.
        <>
          <Text numberOfLines={1} className="min-w-0 flex-1 font-heading text-title font-medium text-foreground">
            {form.name || doc?.filename}
          </Text>
          <Text className="shrink-0 text-caption text-muted-foreground">{docTypeLabel(form.docType)}</Text>
        </>
      }
      onSubmit={submit}
      canSubmit={canSubmit}
      saving={saving}
    >
      <FormSection>
        <FieldRow label="Name">
          <Input value={form.name} onChangeText={(name) => set({ name })} placeholder="Document name" autoFocus />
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
          action={
            <View className="flex-row items-center gap-2">
              {EXPIRY_CATEGORIES.has(form.docType) ? (
                // A hint, not a state: no warning hue (H2).
                <Text className="text-xs text-muted-foreground">Recommended</Text>
              ) : (
                <Text className="text-xs text-muted-foreground">Optional</Text>
              )}
              {form.expiry !== '' && (
                <Button size="xs" variant="ghost" onPress={() => set({ expiry: '' })}>
                  Clear
                </Button>
              )}
            </View>
          }
        >
          <DatePicker value={form.expiry} onChange={(expiry) => set({ expiry })} />
        </FieldRow>
      </FormSection>

      <DetailsDisclosure count={detailsCount}>
        <FormSection>
          {hasDetails && <MetadataSubForm docType={form.docType} value={form.metadata} onChange={(metadata) => set({ metadata })} />}

          <FieldRow label="Tags">
            <TagInput tags={form.tags} onChange={(tags) => set({ tags })} suggestions={tagSuggestions} />
          </FieldRow>

          {showCosts && (
            <FieldRow label="Linked costs">
              <View className="flex-row flex-wrap items-center gap-1.5">
                {linkedCosts.map(({ id, name }) => (
                    // Neutral: the chip is a value in this form, and only its
                    // remove button is a control (H2).
                    <View key={id} className="flex-row items-center gap-1 rounded-full bg-muted py-1 pl-2.5 pr-2">
                      <Text className="text-xs font-medium text-foreground">{name}</Text>
                      <Pressable
                        onPress={() => unlinkCost(id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Unlink ${name}`}
                        hitSlop={8}
                      >
                        <X size={14} className="text-muted-foreground" />
                      </Pressable>
                    </View>
                ))}
              </View>
              {costOptions.length > 0 && (
                <View className="mt-1.5">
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
                </View>
              )}
            </FieldRow>
          )}
        </FormSection>
      </DetailsDisclosure>

      {error && <Text className="text-xs text-destructive">{error}</Text>}
    </ItemFormSheet>
  );
}

/** Mounts only while open (ui withSheetPresence), so a closed sheet costs its screen nothing (HOUP-968). */
export const DocumentEditSheet = withSheetPresence(DocumentEditSheetView);
