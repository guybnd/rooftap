// HOUP-892 (row comments, peek A): the one comments sheet over any list, phone
// side. A row calls core openCommentsSheet(); the app mounts this once with
// its client and who is signed in. It shows the item's name, its comments
// (new ones marked) and the comment box. Web twin:
// apps/web/src/components/comments-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Text } from './text';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  closeCommentsSheet,
  commentsSheetCaption,
  commentsSheetSource,
  useCommentsRead,
  useCommentsSheet,
  type CommentsSheetTarget,
} from '@homeup/core';
import { BottomSheet } from './bottom-sheet';
import { EntityComments, type EntityCommentsProps } from './entity-comments';

export interface CommentsSheetHostProps {
  supabase: SupabaseClient;
  currentUserId: string | null | undefined;
  memberProfiles: EntityCommentsProps['memberProfiles'];
}

export function CommentsSheetHost({ supabase, currentUserId, memberProfiles }: CommentsSheetHostProps) {
  const open = useCommentsSheet();
  // Keep drawing the last item while the sheet slides away.
  const last = React.useRef(open);
  if (open) last.current = open;
  const target = open ?? last.current;
  return (
    <BottomSheet
      open={!!open}
      onOpenChange={(next) => {
        if (!next) closeCommentsSheet();
      }}
      className="max-h-[88%]"
      keyboardGrows
      accessibilityLabel={target ? `Comments on ${target.title}` : 'Comments'}
    >
      {target && (
        // The comments scroll; the box stays at the foot (EntityComments pinBox).
        <View className="shrink px-4 pb-6">
          <Text className="text-caption font-semibold text-muted-foreground">{commentsSheetCaption(target.kind)}</Text>
          <Text className="mb-3 mt-0.5 font-heading text-[22px] text-foreground" numberOfLines={2}>
            {target.title}
          </Text>
          <SheetComments
            key={`${target.kind}:${target.entityId}`}
            target={target}
            supabase={supabase}
            currentUserId={currentUserId}
            memberProfiles={memberProfiles}
          />
        </View>
      )}
    </BottomSheet>
  );
}

/** The item's comments, marking what is new since I last opened them (HOUP-893). */
function SheetComments({ target, ...host }: CommentsSheetHostProps & { target: CommentsSheetTarget }) {
  const read = useCommentsRead(host.supabase, host.currentUserId, target.kind, target.entityId);
  return (
    <EntityComments
      {...commentsSheetSource(target)}
      {...host}
      onChanged={target.onChanged}
      privacy={target.privacy}
      highlightId={target.highlightId}
      newSince={read.since}
      onArrived={read.onArrived}
      pinBox
    />
  );
}
