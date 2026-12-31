'use client';

// HOUP-835: the Files row on an item sheet (a to-do, a policy): the linked
// files, tap to open, "From Documents" and "Attach a file". Hidden while the
// item isn't saved, the server predates file links, or the feature is off.
// Phone twin: apps/mobile/src/components/documents/files-row.tsx.
import { useCallback } from 'react';
import { toast } from '@/lib/toast';
import { FileText, Paperclip } from "@/components/ui/icons";
import { LoadFailed } from '@/components/load-failed';
import { useEntityFiles, useModules, type EntityFiles, type EntityUploadOptions, type Document, type DocumentEntityType, FILES_ROW_FEATURE, FILES_ROW_ITEM_WORD } from '@homeup/core';
import { createClient } from '@/lib/supabase/client';
import { fileUploadInput, signedUrlForDocument, validateDocumentFile } from '@/lib/documents';
import { GroupLabel } from '@/components/ui/group-label';
import { LeadingTile } from '@/components/ui/leading-tile';
import { PropertyDetailChips, PropertyGroup, PropertyRow } from '@/components/ui/item-sheet';
import { LinkedFileList } from './linked-file-list';

export function FilesRow({
  groupId,
  entityType,
  entityId,
  standalone,
  label = 'Files',
  value,
  files,
  privateItem,
  section,
}: {
  groupId: string | null | undefined;
  entityType: DocumentEntityType;
  entityId: string | null | undefined;
  /** Draw its own group, for a sheet that has no property rows (the policy card). */
  standalone?: boolean;
  /** The row's label (a place says "Files and contracts"). */
  label?: string;
  /** The row's value instead of the count (a car names its files, as its mock). */
  value?: string;
  /** The item's files from its own hook (a place reads them for its Lease fact), so both stay in step. */
  files?: EntityFiles;
  /** A "Just me" item: its files still sit in the household's Documents, so say so. */
  privateItem?: boolean;
  /** Draw a part of the sheet in place of a row: a label with who sees the files, and each file in a box. A file added here takes `upload`. */
  section?: { seenBy: (files: readonly Document[]) => string; upload?: EntityUploadOptions };
}) {
  const modules = useModules();
  const feature = FILES_ROW_FEATURE[entityType];
  const enabled = !!feature && modules.feature(feature) && modules.server('documents.entity-files');
  const getClient = useCallback(() => createClient(), []);
  const own = useEntityFiles({ groupId, entityType, entityId, getClient, enabled: enabled && !files });
  const f = files ?? own;
  if (!enabled || !entityId) return null;

  const open = async (doc: Document) => {
    const url = await signedUrlForDocument(createClient(), doc);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
    else toast.error('Could not open the file.');
  };
  const upload = async (file: File) => {
    const problem = validateDocumentFile(file);
    if (problem) {
      toast.error(problem);
      return;
    }
    try {
      await f.upload(fileUploadInput(file), section?.upload);
      toast.success('Saved in Documents.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    }
  };
  const pick = (id: string) => void f.link(id).catch(() => toast.error('Could not link the document.'));

  const list = f.loadFailed ? (
    <LoadFailed message="Couldn't load files" onRetry={f.reload} />
  ) : (
    <LinkedFileList
      boxed={!!section}
      files={f.files}
      loading={f.loading}
      busy={f.busy}
      onOpen={(d) => void open(d)}
      onRemove={(d) => void f.unlink(d).catch(() => toast.error('Could not remove the file.'))}
      removeLabel={`Remove from this ${FILES_ROW_ITEM_WORD[entityType] ?? 'item'}`}
      candidates={f.candidates}
      onPick={pick}
      note={privateItem ? 'Files here are kept in Documents, where everyone in the household can see them.' : undefined}
      onUpload={(file) => void upload(file)}
    />
  );
  if (section) {
    return (
      <div>
        <div className="mb-[9px] mt-4 flex items-center justify-between">
          <GroupLabel tone="later">{label}</GroupLabel>
          {!f.loading && <span className="text-[13px] text-muted-foreground">{section.seenBy(f.files)}</span>}
        </div>
        {list}
      </div>
    );
  }

  const row = (
    <PropertyRow
      id="files"
      leading={<LeadingTile sectionId="documents" Icon={Paperclip} size="sm" />}
      label={label}
      value={f.loadFailed ? 'Not loaded' : (value ?? (f.files.length ? String(f.files.length) : 'None'))}
      valueSet={f.files.length > 0}
      pending={f.loading}
      detail={<PropertyDetailChips items={f.files.map((doc) => ({ key: doc.id, label: doc.title || doc.filename, Icon: FileText }))} />}
    >
      {list}
    </PropertyRow>
  );
  return standalone ? <PropertyGroup>{row}</PropertyGroup> : row;
}
