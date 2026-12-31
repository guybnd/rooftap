// HOUP-835: the Files row on an item sheet (a to-do, a policy): the linked
// files, tap to open, "From Documents" and "Attach a file". Hidden while the
// item isn't saved, the server predates file links, or the feature is off.
// Web twin: apps/web/src/components/documents/files-row.tsx.
import * as React from "react";
import { FileText, Paperclip } from '@homeup/ui/src/icons';
import {
  documentBucket,
  useEntityFiles,
  useModules,
  type Document,
  type DocumentEntityType,
  type EntityFiles,
  type EntityUploadOptions,
  FILES_ROW_FEATURE,
  FILES_ROW_ITEM_WORD,
} from "@homeup/core";
import { View } from "react-native";
import {
  GroupLabel,
  LeadingTile,
  PropertyDetailChips,
  PropertyGroup,
  PropertyRow,
  haptics,
  toast,
  memoRow,
  LoadFailed,
  Text,
} from "@homeup/ui";
import { getCurrentSupabaseClient } from "@/lib/supabase-client";
import { openDocumentExternally } from "./document-preview";
import { LinkedFileList } from "./linked-file-list";
import { pickDocumentFile } from "./pick-document-file";

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const FilesRow = memoRow(FilesRowView);

function FilesRowView({
  groupId,
  entityType,
  entityId,
  standalone,
  label = "Files",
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
  const enabled =
    !!feature &&
    modules.feature(feature) &&
    modules.server("documents.entity-files");
  const getClient = React.useCallback(() => getCurrentSupabaseClient(), []);
  const own = useEntityFiles({
    groupId,
    entityType,
    entityId,
    getClient,
    enabled: enabled && !files,
  });
  const f = files ?? own;
  if (!enabled || !entityId) return null;

  const open = (doc: Document) =>
    void openDocumentExternally(
      getCurrentSupabaseClient(),
      doc.storage_path,
      documentBucket(doc.source),
    );
  const upload = async () => {
    let input;
    try {
      input = await pickDocumentFile();
    } catch {
      toast.error("Couldn't open that file. Try a photo or PDF.");
      return;
    }
    if (!input) return;
    try {
      await f.upload(input, section?.upload);
      haptics.success();
      toast.success("Saved in Documents.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Upload failed. Please try again.",
      );
    }
  };
  const pick = (id: string) =>
    void f.link(id).catch(() => toast.error("Could not link the document."));
  const remove = (doc: Document) => {
    haptics.remove();
    void f.unlink(doc).catch(() => toast.error("Could not remove the file."));
  };

  const list = f.loadFailed ? (
    <LoadFailed message="Couldn't load files" onRetry={f.reload} />
  ) : (
    <LinkedFileList
      boxed={!!section}
      files={f.files}
      loading={f.loading}
      busy={f.busy}
      onOpen={open}
      onRemove={remove}
      removeLabel={`Remove from this ${FILES_ROW_ITEM_WORD[entityType] ?? "item"}`}
      candidates={f.candidates}
      onPick={pick}
      note={
        privateItem
          ? "Files here are kept in Documents, where everyone in the household can see them."
          : undefined
      }
      onUpload={() => void upload()}
    />
  );
  if (section) {
    return (
      <View>
        <View className="mb-[9px] mt-4 flex-row items-center justify-between">
          <GroupLabel tone="later">{label}</GroupLabel>
          {!f.loading && <Text className="text-[13px] text-muted-foreground">{section.seenBy(f.files)}</Text>}
        </View>
        {list}
      </View>
    );
  }

  const row = (
    <PropertyRow
      id="files"
      leading={<LeadingTile sectionId="documents" Icon={Paperclip} size="sm" />}
      label={label}
      value={f.loadFailed ? "Not loaded" : (value ?? (f.files.length ? String(f.files.length) : "None"))}
      valueSet={f.files.length > 0}
      pending={f.loading}
      detail={
        <PropertyDetailChips
          items={f.files.map((doc) => ({ key: doc.id, label: doc.title || doc.filename, Icon: FileText }))}
        />
      }
    >
      {list}
    </PropertyRow>
  );
  return standalone ? <PropertyGroup>{row}</PropertyGroup> : row;
}
