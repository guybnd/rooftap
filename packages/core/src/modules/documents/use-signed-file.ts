'use client';

// The short-lived link that draws a stored file on the screen: the preview,
// the file sheet and the picture on the Tidy sheet, on web and phone.
import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SIGNED_URL_TTL_SECONDS, signedDocumentUrl } from './documents';

/**
 * A fresh link for each file. `undefined` while it is on its way (or while
 * there is no file), `null` when there is none to be had. It follows where the
 * file lives, not the row: a list that reloads hands over a new object for the
 * same file, and must not start the picture again.
 */
export function useSignedFile(getClient: () => SupabaseClient, path: string | null, bucket: string | null): string | null | undefined {
  const [link, setLink] = useState<{ of: string; url: string | null } | null>(null);
  const of = path && bucket ? `${bucket}/${path}` : null;
  useEffect(() => {
    if (!path || !bucket) return;
    let cancelled = false;
    const set = (url: string | null) => {
      if (!cancelled) setLink({ of: `${bucket}/${path}`, url });
    };
    signedDocumentUrl(getClient(), path, SIGNED_URL_TTL_SECONDS, bucket).then(set, () => set(null));
    return () => {
      cancelled = true;
      // A link lives five minutes: a file that opens again gets a new one.
      setLink(null);
    };
    // `getClient` is a plain getter: a new one is no reason for a new link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, bucket]);
  return link && link.of === of ? link.url : undefined;
}
