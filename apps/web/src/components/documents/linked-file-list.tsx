'use client';

// HOUP-835: the list of files linked to one item, with open and remove, and
// optionally "From Documents" plus "Attach a file". One component for every
// place that shows linked files on web: the Files row on a to-do or a policy,
// a bill's and an event's linked documents. Phone twin:
// apps/mobile/src/components/documents/linked-file-list.tsx.
import { useRef } from 'react';
import { FileText, Loader2, Plus, X } from "@/components/ui/icons";
import { fileRunsOut, linkedFileMenu, todayISO, type Document } from '@homeup/core';
import { docTypeLabel, DOCUMENT_ACCEPT_ATTR } from '@/lib/documents';
import { LeadingTile } from '@/components/ui/leading-tile';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { SearchablePicker } from '@/components/ui/searchable-picker';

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
  onUpload?: (file: File) => void;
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
  const inputRef = useRef<HTMLInputElement>(null);
  if (loading) {
    return (
      <div className="flex justify-center py-1.5">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      {files.map((doc) => boxed ? <FileBox key={doc.id} doc={doc} onOpen={onOpen} onRemove={onRemove} removeLabel={removeLabel} /> : (
        <div key={doc.id} className="flex min-h-9 items-center gap-2">
          <button
            type="button"
            onClick={() => onOpen(doc)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-primary"
            aria-label={`Open ${doc.title || doc.filename}`}
          >
            <LeadingTile sectionId="documents" Icon={FileText} size="sm" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{doc.title || doc.filename}</span>
            {showType && <span className="shrink-0 text-[10px] uppercase text-muted-foreground">{docTypeLabel(doc.doc_type)}</span>}
          </button>
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(doc)}
              className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
              aria-label={removeLabel}
              title={removeLabel}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ))}
      {(onPick || onUpload) && (
        <div className="flex items-center gap-2 pt-0.5">
          {onUpload && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-border bg-card px-3 text-xs font-medium text-foreground hover:border-primary/45 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Attach a file
              </button>
              <input
                ref={inputRef}
                type="file"
                accept={DOCUMENT_ACCEPT_ATTR}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onUpload(file);
                }}
              />
            </>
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
        </div>
      )}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/** One file in a box: its name, and when it runs out. A right-click takes it off, and a cross where there is no right-click. */
function FileBox({ doc, onOpen, onRemove, removeLabel }: { doc: Document } & Pick<LinkedFileListProps, 'onOpen' | 'onRemove' | 'removeLabel'>) {
  const name = doc.title || doc.filename;
  const ends = fileRunsOut(doc.expiry_date, todayISO());
  const rowMenu = useRowContextMenu(() => linkedFileMenu(name, removeLabel, () => onOpen(doc), onRemove && (() => onRemove(doc))));
  return (
    <div onContextMenu={rowMenu.onContextMenu} className="file-box flex items-center rounded-[14px] bg-(--muted) text-[13.5px] font-semibold text-foreground">
      <button type="button" onClick={() => onOpen(doc)} aria-label={`Open ${name}`} className="flex min-w-0 flex-1 items-center gap-[9px] px-[11px] py-[9px] text-left">
        <FileText className="size-[17px] shrink-0 text-(--file-box-icon,var(--primary))" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {ends && <span className="shrink-0 text-[12.5px] text-warning">{ends}</span>}
      </button>
      {onRemove && (
        <button type="button" onClick={() => onRemove(doc)} aria-label={removeLabel} className="shrink-0 py-2 pr-3 pl-1 text-muted-foreground [@media(pointer:fine)]:hidden">
          <X className="size-4" />
        </button>
      )}
      {rowMenu.menu}
    </div>
  );
}
