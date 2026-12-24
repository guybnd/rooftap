// HOUP-148: the pure intent-type -> destination decision <ShareIntentHandler/>
// (apps/mobile/src/components/share-intent-handler.tsx) acts on. Split out
// so the MIME-type branching (the part of the handler with real decision
// logic) is unit-testable without mocking expo-share-intent/expo-router/
// expo-file-system — see this file's .test.ts for the "given an intent
// shape, assert the target route" coverage the ticket's plan recommended.
import type { ModuleFeatureId } from '@homeup/core';

export interface ShareIntentFileLike {
  path: string;
  mimeType: string;
  fileName: string;
}

export interface MinimalShareIntent {
  type: 'media' | 'file' | 'text' | 'weburl' | null;
  webUrl: string | null;
  /** The shared words. */
  text?: string | null;
  files: ShareIntentFileLike[] | null;
}

export type ShareRouteDecision =
  | { kind: 'weburl'; href: string }
  | { kind: 'media'; files: ShareIntentFileLike[] }
  /** One photo with Documents off: it starts a home search listing. */
  | { kind: 'listing'; file: ShareIntentFileLike }
  /** Words with no link in them: they wait in a new listing's paste box (HOUP-263). */
  | { kind: 'text'; text: string }
  | { kind: 'ics'; file: ShareIntentFileLike }
  /** Every place that could take this share is in a switched-off module. */
  | { kind: 'unavailable' }
  | { kind: 'none' };

export function isIcsFile(file: { mimeType: string; fileName: string }): boolean {
  return file.mimeType === 'text/calendar' || file.fileName.toLowerCase().endsWith('.ics');
}

// HOUP-1061: a shared picture is saved to Documents at once, so `media` needs
// Documents on. With Documents off, one photo can still start a home search
// listing. A destination in a switched-off module is never used; when none is
// left the share resolves to `unavailable` (module-features.ts).
export function resolveShareRoute(
  intent: MinimalShareIntent,
  feature: (id: ModuleFeatureId) => boolean
): ShareRouteDecision {
  if (intent.type === 'weburl' && intent.webUrl) {
    if (!feature('capture.listing')) return { kind: 'unavailable' };
    return { kind: 'weburl', href: `/apartment/new?listing_url=${encodeURIComponent(intent.webUrl)}` };
  }
  if (intent.type === 'media' && intent.files?.length) {
    if (feature('capture.document')) return { kind: 'media', files: intent.files };
    if (intent.files.length === 1 && feature('capture.listing')) return { kind: 'listing', file: intent.files[0] };
    return { kind: 'unavailable' };
  }
  if (intent.type === 'file' && intent.files?.length) {
    const icsFile = intent.files.find(isIcsFile);
    if (icsFile) return feature('capture.calendar-file') ? { kind: 'ics', file: icsFile } : { kind: 'unavailable' };
  }
  if (intent.type === 'text' && intent.text?.trim()) {
    return feature('capture.listing') ? { kind: 'text', text: intent.text.trim() } : { kind: 'unavailable' };
  }
  return { kind: 'none' };
}
