// HOUP-892 (row comments, peek A): mounts the one @homeup/ui comments sheet
// with this app's client and who is signed in.
import * as React from 'react';
import { usePathname } from 'expo-router';
import { closeCommentsSheet, getCommentsSheet, getSectionByPath, useCommentsSheet } from '@homeup/core';
import { CommentsSheetHost as Sheet, SectionProvider } from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';

export function CommentsSheetHost() {
  const { currentUserId, memberProfiles } = useDataCache();
  // A sheet left open does not follow you to another page (not on the first
  // run: a push link may have just opened it).
  const pathname = usePathname();
  // The sheet showing when this page rendered. A push link can open a new one
  // in the same render that moves to its page: that one stays.
  const shown = useCommentsSheet();
  const lastPath = React.useRef(pathname);
  React.useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (shown && getCommentsSheet() === shown) closeCommentsSheet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  // The sheet takes the ground of the page it opens over, as the page's own sheets do.
  return (
    <SectionProvider sectionId={getSectionByPath(pathname).id}>
      <Sheet supabase={getCurrentSupabaseClient()} currentUserId={currentUserId} memberProfiles={memberProfiles} />
    </SectionProvider>
  );
}
