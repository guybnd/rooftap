'use client';

// The short-lived links that draw a stored file on the screen: the file itself
// (useSignedFile: the preview, the Tidy sheet), or a picture of it
// (useFilePicture: the phone's file sheet).
import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { gatePreviewUrl } from '../../data/file-gate-client';
import { isImageFilename, isPdfFilename } from './document-parts';
import { SIGNED_URL_TTL_SECONDS, signedDocumentUrl } from './documents';

type Mint = (path: string, bucket: string) => Promise<string | null>;

/** A fresh link from `mint` for each file. See useSignedFile. */
function useFileLink(mint: Mint, path: string | null, bucket: string | null): string | null | undefined {
  const [link, setLink] = useState<{ of: string; url: string | null } | null>(null);
  const of = path && bucket ? `${bucket}/${path}` : null;
  useEffect(() => {
    if (!path || !bucket) return;
    let cancelled = false;
    const set = (url: string | null) => {
      if (!cancelled) setLink({ of: `${bucket}/${path}`, url });
    };
    mint(path, bucket).then(set, () => set(null));
    return () => {
      cancelled = true;
      // A link lives five minutes: a file that opens again gets a new one.
      setLink(null);
    };
    // `mint` says how, not which file: a new one is no reason for a new link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, bucket]);
  return link && link.of === of ? link.url : undefined;
}

/**
 * A fresh link for each file. `undefined` while it is on its way (or while
 * there is no file), `null` when there is none to be had. It follows where the
 * file lives, not the row: a list that reloads hands over a new object for the
 * same file, and must not start the picture again.
 */
export function useSignedFile(getClient: () => SupabaseClient, path: string | null, bucket: string | null): string | null | undefined {
  return useFileLink((p, b) => signedDocumentUrl(getClient(), p, SIGNED_URL_TTL_SECONDS, b), path, bucket);
}

/**
 * A picture of a file, for a screen that can only draw pictures: a photo is
 * its own, a PDF's is its first page, drawn by the server. `undefined` while
 * it is on its way, `null` when the file has none.
 */
export function useFilePicture(getClient: () => SupabaseClient, file: { filename: string; storagePath: string; bucket: string } | null): string | null | undefined {
  const pdf = !!file && isPdfFilename(file.filename);
  const drawable = pdf || (!!file && isImageFilename(file.filename));
  const mint: Mint = (p, b) => (pdf ? gatePreviewUrl(b, p) : signedDocumentUrl(getClient(), p, SIGNED_URL_TTL_SECONDS, b));
  const link = useFileLink(mint, drawable ? file!.storagePath : null, file?.bucket ?? null);
  return file && !drawable ? null : link;
}
