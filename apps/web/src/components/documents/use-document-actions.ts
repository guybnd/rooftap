'use client';

// What a document row and the explorer's preview pane can both do to one
// file: adopt a legacy file into the store the first time an action needs a
// store row, share it, and set its expiry reminder.

import { documentName, remindAboutDocument, useAdoptDocument } from '@homeup/core';
import { useState } from 'react';
import { toast } from '@/lib/toast';
import { createClient } from '@/lib/supabase/client';
import { signedDocumentUrl, SIGNED_URL_TTL_SECONDS, type UnifiedDocument } from '@/lib/documents';

// FLUX-234: Web Share API when available (with the file itself, so the OS
// share sheet can hand it to another app), falling back to sharing just the
// signed link, then to opening it in a new tab if navigator.share is absent.
export async function shareDocument(doc: UnifiedDocument): Promise<void> {
  const url = await signedDocumentUrl(createClient(), doc.storagePath, SIGNED_URL_TTL_SECONDS, doc.bucket);
  if (!url) return;
  const label = documentName(doc);
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const file = new File([blob], doc.filename, { type: blob.type || 'application/octet-stream' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: label });
      return;
    }
  } catch (err) {
    // A deliberate cancel of the file-share sheet should not re-pop a second
    // (link-based) share sheet — only genuine failures fall through below.
    if (err instanceof Error && err.name === 'AbortError') return;
  }
  if (navigator.share) {
    try {
      await navigator.share({ url, title: label });
      return;
    } catch {
      // user cancelled or share failed — fall back to opening the file
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** Shares a file that was dropped on Share. A browser opens its share sheet only soon after a press, so after a long drag a message asks for one. */
export function shareDroppedDocument(doc: UnifiedDocument): void {
  if (navigator.userActivation?.isActive === false) toast(`Share ${documentName(doc)}`, { action: { label: 'Share', onClick: () => void shareDocument(doc) } });
  else void shareDocument(doc);
}

export function useDocumentActions(doc: UnifiedDocument, onChanged: () => Promise<void> | void) {
  const [busy, setBusy] = useState(false);

  // An old file is taken into the store the first time an action needs its row.
  const adopt = useAdoptDocument(doc.groupId, createClient);
  const [adoptedId, setAdoptedId] = useState<string | null>(null);
  const storeId = doc.storeId ?? adoptedId;
  const ensureStored = async (): Promise<string | null> => {
    if (storeId) return storeId;
    setBusy(true);
    const row = await adopt(doc);
    setBusy(false);
    if (row) setAdoptedId(row.id);
    return row?.id ?? null;
  };

  // Saves the file under its own name, from a signed link.
  const download = async () => {
    const url = await signedDocumentUrl(createClient(), doc.storagePath, SIGNED_URL_TTL_SECONDS, doc.bucket);
    if (!url) {
      toast.error("Couldn't download that file");
      return;
    }
    try {
      const blob = await (await fetch(url)).blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = doc.filename;
      a.click();
      URL.revokeObjectURL(href);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const createReminder = async () => {
    const id = await ensureStored();
    if (!id) return;
    await remindAboutDocument(createClient(), id, doc);
    await onChanged();
  };

  return { busy, storeId, ensureStored, share: () => shareDocument(doc), download, createReminder };
}
