'use client';

// HOUP-835: the files linked to one item (a to-do, a policy), for the shared
// Files row on web and phone. Links live in document_links; the "From
// Documents" choices come from the synced documents store.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DocType, Document, DocumentEntityType } from '../../types';
import { documents$ } from '../../data/stores/documents-store';
import { useReadAgain } from '../../data/use-reachable';
import { useRows } from '../../data/use-rows';
import { compareStrings } from '../../sort';
import { linkDocument, listDocumentsForEntity, uploadDocument, type DocumentUploadInput } from './documents';

/** The documents a person can still link: not linked yet, A to Z by title. */
export function entityFileCandidates(docs: readonly Document[], linked: readonly Pick<Document, 'id'>[]): Document[] {
  const taken = new Set(linked.map((d) => d.id));
  return docs
    .filter((d) => !taken.has(d.id))
    .sort((a, b) => compareStrings(a.title || a.filename, b.title || b.filename));
}

/** The row's count label: "2" or nothing. */
export function entityFilesCount(files: readonly unknown[]): string | null {
  return files.length > 0 ? String(files.length) : null;
}

export interface EntityFiles {
  /** Linked files, newest link first. */
  files: Document[];
  /** Household documents not linked yet, for the "From Documents" picker. */
  candidates: Document[];
  loading: boolean;
  /** The files could not be read and none are kept here: say so with Try again (`reload`), never "None". */
  loadFailed: boolean;
  reload: () => void;
  busy: boolean;
  link: (documentId: string) => Promise<void>;
  /** Removes the link only: the file stays in Documents. Rejects when it could not. */
  unlink: (doc: Document) => Promise<void>;
  /** Files a new upload in Documents and links it. */
  upload: (input: DocumentUploadInput, options?: EntityUploadOptions) => Promise<Document>;
}

/** How a file added on the item is kept: "Just me" for a private item, and its type when the item says it. */
export interface EntityUploadOptions {
  justMe?: boolean;
  docType?: DocType;
}

/**
 * Linked files for one item. `entityId` null (a new item not saved yet) or
 * `enabled` false loads nothing. `getClient` must be stable.
 */
export function useEntityFiles(opts: {
  groupId: string | null | undefined;
  entityType: DocumentEntityType;
  entityId: string | null | undefined;
  getClient: () => SupabaseClient;
  enabled: boolean;
}): EntityFiles {
  const { groupId, entityType, entityId, getClient, enabled } = opts;
  const active = enabled && !!groupId && !!entityId;
  // The list is kept with the item it was loaded for, so swiping to another
  // policy never shows the last one's files.
  const [loaded, setLoaded] = useState<{ key: string; files: Document[]; failed?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const key = active ? `${entityType}:${entityId}` : '';
  const files = useMemo(() => (loaded && loaded.key === key ? loaded.files : []), [loaded, key]);
  const loading = active && loaded?.key !== key;
  const loadFailed = active && loaded?.key === key && !!loaded.failed;
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const again = useReadAgain(active ? `linked-documents:${key}` : undefined);
  const setFiles = useCallback((next: (prev: Document[]) => Document[]) => setLoaded((l) => (l ? { ...l, files: next(l.files) } : l)), []);
  const allDocs = useRows(documents$(active ? groupId! : undefined));

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    listDocumentsForEntity(getClient(), entityType, entityId!)
      .then((d) => {
        if (!cancelled) setLoaded({ key, files: d });
      })
      .catch(() => {
        if (!cancelled) setLoaded((l) => (l?.key === key ? l : { key, files: [], failed: true }));
      });
    return () => {
      cancelled = true;
    };
  }, [active, key, entityType, entityId, getClient, version, again]);

  const candidates = useMemo(
    () => (active ? entityFileCandidates(allDocs, files) : []),
    [active, allDocs, files],
  );

  const link = useCallback(
    async (documentId: string) => {
      if (!active) return;
      setBusy(true);
      try {
        await linkDocument({ supabase: getClient(), documentId, groupId: groupId!, entityType, entityId: entityId! });
        setVersion((v) => v + 1);
      } finally {
        setBusy(false);
      }
    },
    [active, getClient, groupId, entityType, entityId],
  );

  const unlink = useCallback(
    async (doc: Document) => {
      if (!active) return;
      setFiles((prev) => prev.filter((d) => d.id !== doc.id));
      try {
        const { error } = await getClient()
          .from('document_links')
          .delete()
          .eq('document_id', doc.id)
          .eq('entity_type', entityType)
          .eq('entity_id', entityId!);
        if (error) throw new Error('Could not remove the file.');
      } finally {
        setVersion((v) => v + 1);
      }
    },
    [active, getClient, entityType, entityId, setFiles],
  );

  const upload = useCallback(
    async (input: DocumentUploadInput, options: EntityUploadOptions = {}) => {
      if (!active) throw new Error('Save this first, then add files.');
      setBusy(true);
      try {
        const supabase = getClient();
        const doc = await uploadDocument({
          supabase,
          groupId: groupId!,
          input,
          docType: options.docType ?? 'other',
          justMe: options.justMe,
          source: 'capture',
          title: input.filename.replace(/\.[^.]+$/, ''),
        });
        try {
          await linkDocument({ supabase, documentId: doc.id, groupId: groupId!, entityType, entityId: entityId! });
        } catch {
          throw new Error('Saved in Documents, but not attached here. Pick it from Documents.');
        }
        setVersion((v) => v + 1);
        return doc;
      } finally {
        setBusy(false);
      }
    },
    [active, getClient, groupId, entityType, entityId],
  );

  return { files, candidates, loading, loadFailed, reload, busy, link, unlink, upload };
}
