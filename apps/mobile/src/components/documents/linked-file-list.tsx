// HOUP-835: the list of files linked to one item, with open and remove, and
// optionally "From Documents" plus "Attach a file". One component for every
// place that shows linked files on the phone: the Files row on a to-do or a
// policy, and an event's tickets. Web twin:
// apps/web/src/components/documents/linked-file-list.tsx.
import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { FileText, Plus, X } from '@homeup/ui/src/icons';
import { docTypeLabel, fileRunsOut, todayISO, type Document } from '@homeup/core';
import { ActionMenu, LeadingTile, SearchablePicker, Text, useThemeMaterial, type ActionMenuAnchor } from '@homeup/ui';

export interface LinkedFileListProps {
  files: Document[];
  onOpen: (doc: Document) => void;
  onRemove?: (doc: Document) => void;
  /** Said on the remove button: "Remove from this to-do". */
  removeLabel?: string;
  /** Documents that can still be linked; leave out to hide the picker. */
  candidates?: Document[];
  onPick?: (documentId: string) => void;
  /** Leave out to hide "Attach a file". */
  onUpload?: () => void;
  busy?: boolean;
  loading?: boolean;
  /** Each file's type beside its name ("Invoice"). */
  showType?: boolean;
  /** A line under the list. */
  note?: string;
  /** Each file in a box of its own, with when it runs out in place of a remove button (a check's sheet). */
  boxed?: boolean;
}

export function LinkedFileList({ files, onOpen, onRemove, removeLabel = 'Remove', candidates, onPick, onUpload, busy, loading, showType, note, boxed }: LinkedFileListProps) {
  if (loading) return <ActivityIndicator size="small" className="py-2" />;
  return (
    <View className={boxed ? "gap-[7px]" : "gap-1"}>
      {files.map((doc) => boxed ? <FileBox key={doc.id} doc={doc} onOpen={onOpen} onRemove={onRemove} removeLabel={removeLabel} /> : (
        <View key={doc.id} className="min-h-11 flex-row items-center gap-2">
          <Pressable
            className="min-w-0 flex-1 flex-row items-center gap-2"
            accessibilityRole="button"
            accessibilityLabel={`Open ${doc.title || doc.filename}`}
            onPress={() => onOpen(doc)}
          >
            <LeadingTile sectionId="documents" Icon={FileText} size="sm" />
            <Text numberOfLines={1} className="flex-1 text-sm font-medium text-foreground">
              {doc.title || doc.filename}
            </Text>
            {showType && <Text className="text-xs uppercase text-muted-foreground">{docTypeLabel(doc.doc_type)}</Text>}
          </Pressable>
          {onRemove && (
            <Pressable onPress={() => onRemove(doc)} hitSlop={10} accessibilityRole="button" accessibilityLabel={removeLabel}>
              <X size={16} className="text-muted-foreground" />
            </Pressable>
          )}
        </View>
      ))}
      {(onPick || onUpload) && (
        <View className="flex-row items-center gap-2 pt-1">
          {onUpload && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Attach a file"
              disabled={busy}
              onPress={onUpload}
              hitSlop={{ top: 6, bottom: 6 }}
              className="h-9 flex-row items-center gap-1.5 rounded-full border border-dashed border-border bg-card px-3"
            >
              {busy ? <ActivityIndicator size="small" /> : <Plus size={14} className="text-foreground" />}
              <Text className="text-caption font-medium text-foreground">Attach a file</Text>
            </Pressable>
          )}
          {onPick && candidates && (
            <SearchablePicker
              options={candidates.map((d) => ({ value: d.id, primary: d.title || d.filename, secondary: docTypeLabel(d.doc_type) }))}
              value={null}
              onChange={onPick}
              placeholder="From Documents"
              searchPlaceholder="Search documents"
              emptyText="No documents yet"
              ariaLabel="Choose a document"
              disabled={busy}
              className="flex-1"
            />
          )}
        </View>
      )}
      {!!note && <Text className="text-xs text-muted-foreground">{note}</Text>}
    </View>
  );
}

/** One file in a box: its name, and when it runs out. A long press takes it off. */
function FileBox({ doc, onOpen, onRemove, removeLabel }: { doc: Document } & Pick<LinkedFileListProps, 'onOpen' | 'onRemove' | 'removeLabel'>) {
  const { pop, look } = useThemeMaterial();
  const name = doc.title || doc.filename;
  const ends = fileRunsOut(doc.expiry_date, todayISO());
  const [anchor, setAnchor] = React.useState<ActionMenuAnchor | null>(null);
  const box = React.useRef<View>(null);
  const hold = () => box.current?.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }));
  return (
    <>
      <Pressable
        ref={box}
        accessibilityRole="button"
        accessibilityLabel={`Open ${name}`}
        accessibilityActions={onRemove ? [{ name: 'remove', label: removeLabel }] : undefined}
        onAccessibilityAction={() => onRemove?.(doc)}
        onPress={() => onOpen(doc)}
        onLongPress={onRemove ? hold : undefined}
        className="flex-row items-center gap-[9px] rounded-[14px] bg-muted px-[11px] py-[9px]"
      >
        <FileText size={17} color={pop && look.dark ? look.blocks?.cyan : undefined} className={pop && look.dark ? undefined : 'text-primary'} />
        <Text numberOfLines={1} className="flex-1 text-[13.5px] font-semibold text-foreground">
          {name}
        </Text>
        {!!ends && <Text className="text-[12.5px] font-semibold text-warning">{ends}</Text>}
      </Pressable>
      {anchor && (
        <ActionMenu
          anchor={anchor}
          onClose={() => setAnchor(null)}
          items={[
            {
              key: 'remove',
              label: removeLabel ?? 'Remove',
              Icon: X,
              onPress: () => {
                setAnchor(null);
                onRemove?.(doc);
              },
            },
          ]}
        />
      )}
    </>
  );
}
