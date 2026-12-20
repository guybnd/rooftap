// HOUP-892 (row comments, peek A): mounts the one @homeup/ui comments sheet
// with this app's client and who is signed in.
import * as React from 'react';
import { closeCommentsSheetOnLeave, getSectionByPath, useCommentsSheet } from '@homeup/core';
import { CommentsSheetHost as Sheet, SectionProvider } from '@homeup/ui';
import { useRouteChange, useRouteSelect } from '@/lib/route-now';
import { useDataCache } from '@/lib/data-cache';
import { getBoundSupabaseClient, onSupabaseClientChange } from '@/lib/supabase-client';

export function CommentsSheetHost() {
  const { currentUserId, memberProfiles } = useDataCache();
  // HOUP-962: this host mounts at the root, also before sign-in, when no
  // client is bound yet. The throwing getter crashed a fresh install on its
  // first launch. The sheet waits for a client and a signed-in person.
  const supabase = React.useSyncExternalStore(onSupabaseClientChange, getBoundSupabaseClient);
  // A sheet left open does not follow you to another page (not on the first
  // run: a push link may have just opened it). Heard without a render (lib/route-now.ts).
  // The sheet showing when this page rendered. A push link can open a new one
  // in the same render that moves to its page: that one stays.
  const shown = useCommentsSheet();
  const shownRef = React.useRef(shown);
  React.useLayoutEffect(() => {
    shownRef.current = shown;
  });
  useRouteChange((next) => closeCommentsSheetOnLeave(shownRef.current, next));
  // Renders again only when the page's section changes.
  const sectionId = useRouteSelect((p) => getSectionByPath(p ?? '/').id);
  if (!supabase || !currentUserId) return null;
  // The sheet takes the ground of the page it opens over, as the page's own sheets do.
  return (
    <SectionProvider sectionId={sectionId}>
      <Sheet supabase={supabase} currentUserId={currentUserId} memberProfiles={memberProfiles} />
    </SectionProvider>
  );
}
