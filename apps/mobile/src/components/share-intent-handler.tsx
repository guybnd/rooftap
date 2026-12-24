// HOUP-148: root-mounted sibling (same mount pattern as this file's
// `WidgetSync` in _layout.tsx) that drains a pending Android share intent
// (expo-share-intent's `useShareIntent()`) and routes it, keyed off the
// share's MIME-derived `type` — URL and .ics shares are unambiguously a
// listing/calendar-import destination and route immediately; an image/file
// share is saved to Documents at once with no questions (HOUP-1061). Only a
// household with Documents off sends one photo to a new listing instead.
//
// `app/+native-intent.ts` handles the cold-start deep link redirect so
// expo-router never tries to resolve the raw share-extension path; this
// component picks the intent up once expo-share-intent has parsed it,
// regardless of which screen the redirect landed on.
import { useEffect, useMemo, useState } from 'react';
import { FileSystem } from '@/lib/device/files';
import { useRouter, type Href } from 'expo-router';
import { useShareIntent } from '@/lib/platform/share-intent';
import { SheetPresence, toast } from '@homeup/ui';
import { getEnabledModules, isFeatureEnabled } from '@homeup/core';
import { setPendingShareIcs, setPendingShareImages, setPendingShareText } from '@/lib/share-ingest';
import { resolveShareRoute, type ShareIntentFileLike } from '@/lib/share-intent-routing';
import { useDataCache } from '@/lib/data-cache';
import { CaptureFlow, type CaptureFlowInitialShare } from '@/components/documents/capture-flow';
import { useOpenRoute } from '@/lib/tab-routes';

export function ShareIntentHandler() {
  const router = useRouter();
  const openRoute = useOpenRoute();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent();
  const { group, loading } = useDataCache();
  const groupId = group?.id ?? null;
  // A share can open the app cold: the household, and the modules it has on, arrive a
  // moment later. Until then nobody is known to be signed out.
  const waiting = loading && !groupId;

  // The shared file(s) <CaptureFlow/> saves as soon as it opens. Held as plain component
  // state (not a share-ingest module slot) since CaptureFlow is mounted
  // right here, not reached via router — no oversized-param hand-off to
  // avoid, unlike the .ics/apartment-listing paths below which do cross a
  // screen boundary.
  const [shareFiles, setShareFiles] = useState<ShareIntentFileLike[] | null>(null);

  useEffect(() => {
    if (!hasShareIntent || waiting) return;

    let cancelled = false;

    (async () => {
      // Modules: only destinations whose modules are on (module-features.ts).
      const enabled = getEnabledModules();
      const decision = resolveShareRoute(shareIntent, (id) => isFeatureEnabled(id, enabled));
      if (!groupId && (decision.kind === 'media' || decision.kind === 'text')) {
        // Signed out, or in no household: saving a file needs one, and the words would be lost on a page that cannot open.
        toast.message('Sign in first, then reopen the share to add this.');
      } else if (decision.kind === 'weburl') {
        openRoute(decision.href);
      } else if (decision.kind === 'media') {
        setShareFiles(decision.files);
      } else if (decision.kind === 'ics') {
        const text = await FileSystem.readAsStringAsync(decision.file.path);
        if (cancelled) return;
        setPendingShareIcs(text);
        router.push('/apartment/share-calendar' as Href);
      } else if (decision.kind === 'listing') {
        setPendingShareImages([decision.file.path]);
        router.push('/apartment/new' as Href);
      } else if (decision.kind === 'text') {
        setPendingShareText(decision.text);
        router.push('/apartment/new' as Href);
      } else if (decision.kind === 'unavailable') {
        toast.message('Nothing in Rooftap can take this yet.');
      } else {
        // AC: an unhandled mime (kind:'none') must surface, not silently drop.
        toast.error("Rooftap can't add this from a share. Try a photo, a link or some text.");
      }
      if (!cancelled) resetShareIntent();
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasShareIntent, waiting]);

  // Memoized on `shareFiles`: CaptureFlow saves each new initialShare object
  // once, so a new one on every render would save the files again.
  const initialShare: CaptureFlowInitialShare | undefined = useMemo(
    () =>
      shareFiles
        ? { files: shareFiles.map((f) => ({ uri: f.path, filename: f.fileName, mimeType: f.mimeType })) }
        : undefined,
    [shareFiles]
  );

  if (!groupId) return null;

  // Mounted only while a share is open, and through its close (SheetPresence).
  return (
    <SheetPresence open={!!shareFiles}>
      <CaptureFlow
        open={!!shareFiles}
        onClose={() => setShareFiles(null)}
        groupId={groupId}
        initialShare={initialShare}
      />
    </SheetPresence>
  );
}
