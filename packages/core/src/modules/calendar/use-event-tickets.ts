'use client';

// The tickets kept with an event, for both apps' event sheets. A new file goes
// to Documents' "Event tickets" folder (event-tickets.ts); a document that is
// already there is only linked. A saved event links at once. A new event holds
// its tickets as `pending` and links them after it saves.

import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Document } from '../../types';
import { useReadAgain } from '../../data/use-reachable';
import { appToast } from '../../app-toast';
import { errorText } from '../../error-text';
import { listDocuments, listDocumentsForEntity, unlinkDocument, type DocumentUploadInput } from '../documents/documents';
import { EVENT_TICKETS_FOLDER_NAME, linkEventTicket, saveEventTicket } from './event-tickets';

/** What a ticket row shows. */
export type EventTicketDoc = Pick<Document, 'id' | 'title' | 'filename'>;

export function useEventTickets({
  open,
  enabled,
  groupId,
  eventId,
  first,
  getClient,
}: {
  open: boolean;
  /** Documents and Calendar are both on ('calendar.event-documents'). */
  enabled: boolean;
  groupId: string;
  /** The saved event, or null while it is new. */
  eventId: string | null;
  /** Tickets a new event starts with. */
  first?: readonly Document[] | null;
  getClient: () => SupabaseClient;
}) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [linked, setLinked] = useState<Document[]>([]);
  const [pending, setPending] = useState<Document[]>(() => [...(first ?? [])]);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPending([...(first ?? [])]);
  }

  const again = useReadAgain(`documents:${groupId}`, eventId ? `linked-documents:event:${eventId}` : undefined);
  useEffect(() => {
    if (!open || !enabled || !groupId) return;
    let live = true;
    void (async () => {
      const client = getClient();
      const [all, own] = await Promise.all([
        listDocuments(client, groupId),
        eventId ? listDocumentsForEntity(client, 'event', eventId) : Promise.resolve<Document[]>([]),
      ]);
      if (!live) return;
      setDocuments(all);
      setLinked(own);
    })().catch(() => {
      // Never read here: the sheet shows no documents to pick, and the rest of it works.
    });
    return () => {
      live = false;
    };
    // `getClient` only fetches the app's one client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, enabled, groupId, eventId, version, again]);

  const shown = eventId ? linked : pending;
  const candidates = useMemo(() => documents.filter((d) => !shown.some((s) => s.id === d.id)), [documents, shown]);

  const keep = async (input: DocumentUploadInput) => {
    const doc = await saveEventTicket({ supabase: getClient(), groupId, input, eventId });
    if (eventId) setVersion((v) => v + 1);
    else setPending((list) => [...list, doc]);
  };

  /** Uploads a file someone chose for the event. */
  const add = async (input: DocumentUploadInput) => {
    setBusy(true);
    try {
      await keep(input);
      appToast.success(`Saved to ${EVENT_TICKETS_FOLDER_NAME} in Documents.`);
    } catch (err) {
      appToast.error(errorText(err, 'Upload failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  /** Adds a document that is already in Documents. */
  const pick = async (documentId: string) => {
    const doc = documents.find((d) => d.id === documentId);
    if (!doc) return;
    if (!eventId) {
      setPending((list) => (list.some((d) => d.id === doc.id) ? list : [...list, doc]));
      return;
    }
    setBusy(true);
    try {
      await linkEventTicket(getClient(), groupId, doc.id, eventId);
      setVersion((v) => v + 1);
    } catch {
      appToast.error('Could not link the document.');
    } finally {
      setBusy(false);
    }
  };

  /** Takes a ticket off the event. The file stays in Documents. */
  const remove = async (documentId: string) => {
    if (!eventId) {
      setPending((list) => list.filter((d) => d.id !== documentId));
      return;
    }
    setLinked((list) => list.filter((d) => d.id !== documentId));
    try {
      await unlinkDocument(getClient(), { document_id: documentId, entity_type: 'event', entity_id: eventId });
    } catch {
      // It is still linked: load the list again, so it comes back.
      setVersion((v) => v + 1);
    }
  };

  /** Links what a new event held, once it saved. */
  const linkPending = (savedId: string) => {
    if (!enabled || pending.length === 0) return;
    void (async () => {
      const client = getClient();
      await Promise.all(pending.map((doc) => linkEventTicket(client, groupId, doc.id, savedId)));
    })().catch(() => appToast.error('Event saved, but a ticket could not be linked. Add it again from the event.'));
  };

  return { shown, candidates, busy, add, pick, remove, keep, linkPending };
}

export type EventTicketsState = ReturnType<typeof useEventTickets>;
