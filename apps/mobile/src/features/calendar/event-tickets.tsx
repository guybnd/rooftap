// The event form's Tickets section (household feedback: "from an event edit,
// upload a ticket and save it, not for parsing, just to have it handy, or
// select one from my docs"). Native side of web's Attachment section in
// apps/web/src/app/calendar/event-modal.tsx. A new file goes to Documents'
// "Event tickets" folder (core event-tickets.ts); picking an existing document
// only links it. Links are live for a saved event; a new event holds them as
// `pending` until it saves (the form links them then).
import * as React from 'react';
import {
  documentBucket,
  EVENT_TICKETS_FOLDER_NAME,
  listDocuments,
  listDocumentsForEntity,
  linkEventTicket,
  saveEventTicket,
  unlinkDocument,
  type Document,
} from '@homeup/core';
import { FieldRow, haptics, toast } from '@homeup/ui';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { openDocumentExternally } from '@/components/documents/document-preview';
import { LinkedFileList } from '@/components/documents/linked-file-list';
import { pickDocumentFile } from '@/components/documents/pick-document-file';

export interface EventTicketsProps {
  open: boolean;
  groupId: string;
  /** The saved event, or null while it's new. */
  eventId: string | null;
  pending: Document[];
  onPendingChange: (next: Document[]) => void;
  /** Bumped by the form when it saved a scanned ticket, so the list reloads. */
  version: number;
}

export function EventTickets({ open, groupId, eventId, pending, onPendingChange, version }: EventTicketsProps) {
  const [linked, setLinked] = React.useState<Document[]>([]);
  const [groupDocs, setGroupDocs] = React.useState<Document[]>([]);
  const [reload, setReload] = React.useState(0);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const supabase = getCurrentSupabaseClient();
    void Promise.all([
      listDocuments(supabase, groupId),
      eventId ? listDocumentsForEntity(supabase, 'event', eventId) : Promise.resolve([] as Document[]),
    ])
      .then(([docs, forEvent]) => {
        if (cancelled) return;
        setGroupDocs(docs);
        setLinked(forEvent);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, groupId, eventId, reload, version]);

  const shown = eventId ? linked : pending;
  const shownIds = new Set(shown.map((d) => d.id));

  const addFile = async () => {
    let input;
    try {
      input = await pickDocumentFile();
    } catch {
      toast.error("Couldn't open that file. Try a photo or PDF.");
      return;
    }
    if (!input) return;
    setBusy(true);
    try {
      const doc = await saveEventTicket({ supabase: getCurrentSupabaseClient(), groupId, input, eventId });
      if (eventId) setReload((v) => v + 1);
      else onPendingChange([...pending, doc]);
      haptics.success();
      toast.success(`Saved to ${EVENT_TICKETS_FOLDER_NAME} in Documents.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const pickExisting = async (documentId: string) => {
    const doc = groupDocs.find((d) => d.id === documentId);
    if (!doc) return;
    if (!eventId) {
      onPendingChange([...pending, doc]);
      return;
    }
    setBusy(true);
    try {
      await linkEventTicket(getCurrentSupabaseClient(), groupId, doc.id, eventId);
      setReload((v) => v + 1);
    } catch {
      toast.error('Could not link the document.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (doc: Document) => {
    haptics.remove();
    if (!eventId) {
      onPendingChange(pending.filter((d) => d.id !== doc.id));
      return;
    }
    // Unlinks only: the file stays in Documents.
    setLinked((prev) => prev.filter((d) => d.id !== doc.id));
    await unlinkDocument(getCurrentSupabaseClient(), { document_id: doc.id, entity_type: 'event', entity_id: eventId }).catch(() =>
      setReload((v) => v + 1)
    );
  };

  return (
    <FieldRow label="Tickets" hint={`New files are kept in ${EVENT_TICKETS_FOLDER_NAME} in Documents.`}>
      <LinkedFileList
        files={shown}
        busy={busy}
        onOpen={(doc) => void openDocumentExternally(getCurrentSupabaseClient(), doc.storage_path, documentBucket(doc.source))}
        onRemove={(doc) => void remove(doc)}
        removeLabel="Remove from this event"
        candidates={groupDocs.filter((d) => !shownIds.has(d.id))}
        onPick={(id) => void pickExisting(id)}
        onUpload={() => void addFile()}
      />
    </FieldRow>
  );
}
