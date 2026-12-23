// The event form's Tickets section (household feedback: "from an event edit,
// upload a ticket and save it, not for parsing, just to have it handy, or
// select one from my docs"). The logic is core's useEventTickets.
import * as React from 'react';
import { documentBucket, EVENT_TICKETS_FOLDER_NAME, type EventTicketsState } from '@homeup/core';
import { FieldRow, haptics, toast } from '@homeup/ui';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { openDocumentExternally } from '@/components/documents/document-preview';
import { LinkedFileList } from '@/components/documents/linked-file-list';
import { pickDocumentFile } from '@/components/documents/pick-document-file';

export function EventTickets({ tickets }: { tickets: EventTicketsState }) {
  const addFile = async () => {
    let input;
    try {
      input = await pickDocumentFile();
    } catch {
      toast.error("Couldn't open that file. Try a photo or PDF.");
      return;
    }
    if (input) await tickets.add(input);
  };

  return (
    <FieldRow label="Tickets" hint={`New files are kept in ${EVENT_TICKETS_FOLDER_NAME} in Documents.`}>
      <LinkedFileList
        files={tickets.shown}
        busy={tickets.busy}
        onOpen={(doc) => void openDocumentExternally(getCurrentSupabaseClient(), doc.storage_path, documentBucket(doc.source))}
        onRemove={(doc) => {
          haptics.remove();
          void tickets.remove(doc.id);
        }}
        removeLabel="Remove from this event"
        candidates={tickets.candidates}
        onPick={(id) => void tickets.pick(id)}
        onUpload={() => void addFile()}
      />
    </FieldRow>
  );
}
