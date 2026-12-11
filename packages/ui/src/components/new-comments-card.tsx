// HOUP-893 (row comments, unread B): Home's "New comments" card, phone side.
// Each item with comments by others that you have not opened since shows one
// line; a tap opens its comments sheet, which marks them read. Web twin:
// apps/web/src/components/new-comments-card.tsx.
import * as React from 'react';
import { AppState, Pressable, View } from 'react-native';
import { Text } from './text';
import type { SupabaseClient } from '@supabase/supabase-js';
import { COMMENT_LOOK, openCommentsSheet, useUnreadComments, type UnreadComments } from '@homeup/core';
import { ListGroup } from './list-item';
import * as haptics from '../lib/haptics';

type MemberProfiles = Record<string, { email: string; name: string | null; avatar: string | null }>;

export interface NewCommentsCardProps {
  supabase: SupabaseClient;
  groupId: string | null | undefined;
  memberProfiles: MemberProfiles;
  className?: string;
}

/** Catch up when the app comes back to the front. */
function onAppReturn(refresh: () => void): () => void {
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
  });
  return () => sub.remove();
}

export function NewCommentsCard({ supabase, groupId, memberProfiles, className }: NewCommentsCardProps) {
  const { items } = useUnreadComments(supabase, groupId, onAppReturn);
  if (items.length === 0) return null;
  const nameOf = (id: string) => memberProfiles[id]?.name ?? memberProfiles[id]?.email?.split('@')[0] ?? 'Someone';
  const open = (i: UnreadComments) => {
    haptics.select();
    openCommentsSheet({ kind: i.kind, entityId: i.entityId, title: i.title, privacy: i.privacy });
  };
  return (
    // The theme's own card (ListGroup), as Home's other cards.
    <ListGroup className={className} accessibilityLabel="New comments">
      <View className="px-3 py-2.5">
        <View className="flex-row items-center gap-2">
          <View
            className="rounded-full border-foreground"
            style={{ width: 10, height: 10, borderWidth: 1.5, backgroundColor: COMMENT_LOOK.pink }}
          />
          <Text className="text-body font-extrabold text-foreground">New comments</Text>
          <Text className="ml-auto text-caption font-bold text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {items.length}
          </Text>
        </View>
        <View className="mt-2 gap-1.5">
          {items.map((i) => {
            const who = nameOf(i.lastUserId);
            return (
              <Pressable
                key={`${i.kind}:${i.entityId}`}
                onPress={() => open(i)}
                accessibilityRole="button"
                accessibilityLabel={`${i.title}: ${who} wrote ${i.lastContent}`}
                className="flex-row items-center gap-2"
              >
                <View
                  className="items-center justify-center rounded-full border-foreground bg-muted"
                  style={{ width: COMMENT_LOOK.avatar, height: COMMENT_LOOK.avatar, borderWidth: 1.5 }}
                >
                  <Text className="text-[10px] font-extrabold uppercase text-foreground">{who.charAt(0)}</Text>
                </View>
                <Text className="flex-1 text-[13px] text-foreground" numberOfLines={1}>
                  <Text className="font-bold">{i.title}</Text> · {i.lastContent}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </ListGroup>
  );
}
