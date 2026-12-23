// HOUP-123: native port of apps/web/src/components/entity-comments.tsx. State
// (load/add/delete, optimistic with rollback) lives in @homeup/core's
// useEntityComments — shared with the web component so the two platforms
// never fork comment CRUD, only markup. Takes `supabase` as a prop (mirrors
// @homeup/core/documents.ts's injectable-client convention) so this stays
// decoupled from either platform's client singleton.
//
// HOUP-876: @ tags. The draft is core useMentionDraft (shared with the web
// box), the rules core mentions.ts and comment-mentions.ts; this file draws
// the @ list (pick page tag=A), the pink tags and the glow on a comment a
// push opened.
import * as React from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View, type ScrollView } from 'react-native';
import { Send, Trash2 } from '../icons';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  COMMENT_LOOK,
  type EntityComment,
  commentKey,
  commentsOldestFirst,
  MENTION_LOOK,
  isNewComment,
  NO_ONE_TO_TAG,
  commentDateLabel,
  mentionSegments,
  mentionedNames,
  taggablePeople,
  timeAgo,
  useEntityComments,
  useMentionDraft,
  caretAfterEdit,
  useModules,
  writtenWhileWaiting,
  type CommentItemPrivacy,
  type MentionOption,
  type MemberProfiles,
} from '@homeup/core';
import { cn } from '../lib/cn';
import * as haptics from '../lib/haptics';
import { useThemeMaterial } from '../theme/theme-provider';
import { useHueFill } from '../lib/hue-fill';
import { useStickerStyle } from './sticker';
import { BottomSheetScrollView } from './bottom-sheet-scroll-view';
import Animated from 'react-native-reanimated';
import { CommentMotionRow, useCommentSend } from './comment-send-motion';
import { CachedImage } from './cached-image';
import { LoadFailed } from './load-failed';

export interface EntityCommentsProps {
  /** Comments table, e.g. "household_task_comments" */
  table: string;
  /** Foreign-key column on that table, e.g. "household_task_id" */
  fkColumn: string;
  /** The parent entity's id. */
  entityId: string;
  supabase: SupabaseClient;
  currentUserId: string | null | undefined;
  memberProfiles: MemberProfiles;
  onChanged?: () => void;
  className?: string;
  /** HOUP-876: who can see the item, so @ offers only them (a Just me item offers nobody). */
  privacy?: CommentItemPrivacy;
  /** What the item is called in the @ list's heading: "Can see this to-do". */
  itemLabel?: string;
  /** A comment a push opened: it glows for a moment. */
  highlightId?: string | null;
  /**
   * HOUP-892/893: when I last read this item's comments. Comments by others
   * after it are marked New; null marks them all; undefined marks none.
   */
  newSince?: string | null;
  /** Someone else's comment came in while the list is open (core useCommentsRead). */
  onArrived?: () => void;
  /**
   * HOUP-892: the comments sheet. The box stays at the foot while the
   * comments scroll above it, and the @ list opens in place over the box.
   */
  pinBox?: boolean;
  /**
   * HOUP-837: "update" draws the Updates timeline of the admin-info pick
   * (a dot, the text, "name · date", newest first) under to-dos and policies.
   */
  noun?: 'comment' | 'update';
  /** The item waits on someone since then: updates written since wear the Waiting on yellow. */
  waitingSince?: string | null;
}

export function EntityComments({
  table,
  fkColumn,
  entityId,
  supabase,
  currentUserId,
  memberProfiles,
  onChanged,
  className,
  privacy,
  itemLabel = 'item',
  highlightId,
  newSince,
  onArrived,
  pinBox = false,
  noun = 'comment',
  waitingSince,
}: EntityCommentsProps) {
  const target = React.useMemo(() => ({ table, fkColumn, entityId }), [table, fkColumn, entityId]);
  const { comments, loading, error, loadFailed, reload, addComment, removeComment } = useEntityComments(
    supabase,
    target,
    currentUserId,
    onChanged,
    onArrived,
  );
  const canTag = useModules().server('comments.mentions');
  const people = React.useMemo(
    () => taggablePeople(privacy ?? {}, memberProfiles, currentUserId),
    [privacy?.private, privacy?.owner, memberProfiles, currentUserId], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const draft = useMentionDraft(people, canTag, !!privacy?.private);
  // The round send button is a small sticker (Pop's hard drop, Graphite's soft one).
  const sendSticker = useStickerStyle({
    fill: COMMENT_LOOK.send,
    drop: 's',
    line: 2,
    shape: 'pill',
  });
  const text = draft.text;
  // HOUP-920: oldest first, the newest by the box, and the send move.
  const ordered = React.useMemo(() => commentsOldestFirst(comments), [comments]);
  const ready = !loading && comments.some((c) => c.id === highlightId);
  const scrollRef = React.useRef<ScrollView>(null);
  const toEnd = React.useCallback(() => scrollRef.current?.scrollToEnd({ animated: false }), []);
  // After a send the list holds on its newest comment while the sheet and the
  // list settle (the new row, the keyboard, the sheet's height).
  const stickUntil = React.useRef(0);
  const holdEnd = React.useCallback(() => {
    if (Date.now() < stickUntil.current) toEnd();
  }, [toEnd]);
  const inputRef = React.useRef<TextInput>(null);
  // Whether the list sits at its newest comment, so a live reply scrolls into view only then.
  const atEnd = React.useRef(true);
  const onScrollEnd = (e: { nativeEvent: { contentOffset: { y: number }; layoutMeasurement: { height: number }; contentSize: { height: number } } }) => {
    const n = e.nativeEvent;
    atEnd.current = n.contentOffset.y + n.layoutMeasurement.height >= n.contentSize.height - 40;
  };
  const showArrived = React.useCallback(() => {
    if (atEnd.current) requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, []);
  // The sheet opens on the newest comment, by the box, or on the one a push asks for.
  const opened = React.useRef(false);
  const scrolledTo = React.useRef<string | null>(null);
  const onRowY = React.useCallback(
    (id: string, y: number) => {
      if (!pinBox || !highlightId || id !== highlightId || scrolledTo.current === id) return;
      scrolledTo.current = id;
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 40), animated: true }));
    },
    [pinBox, highlightId],
  );
  const send = useCommentSend({ pinBox, onSent: toEnd, onArrived: showArrived, onRowY });
  // A pick moves the caret once, after the tag; the next selection event lets go.
  const [place, setPlace] = React.useState<{ start: number; end: number } | undefined>();
  const [glowing, setGlowing] = React.useState(false);
  React.useEffect(() => {
    if (!highlightId || !ready) return;
    setGlowing(true);
    const t = setTimeout(() => setGlowing(false), MENTION_LOOK.glowMs);
    return () => clearTimeout(t);
  }, [highlightId, ready]);

  const pick = (person: MentionOption) => {
    haptics.select();
    const caret = draft.choose(person);
    setPlace({ start: caret, end: caret });
  };

  const handleSubmit = async () => {
    const content = text.trim();
    if (!content) return;
    const mentions = draft.mentions;
    stickUntil.current = Date.now() + 800;
    send.pressSend();
    // clear() also resets the keyboard's half-typed word, so the next letter
    // typed is not swallowed by it.
    inputRef.current?.clear();
    draft.setText('');
    const ok = await addComment(content, mentions);
    if (!ok) draft.setText(content);
  };

  const getDisplayName = (userId: string) => {
    if (userId === currentUserId) return 'You';
    const profile = memberProfiles[userId];
    if (profile?.name) return profile.name;
    if (profile?.email) return profile.email.split('@')[0];
    return 'User';
  };

  const sunDot = useHueFill('sun').fill;
  const skyDot = useHueFill('sky').fill;
  const firstName = (userId: string) => {
    const profile = memberProfiles[userId];
    if (profile?.name) return profile.name.split(/\s+/)[0];
    if (profile?.email) return profile.email.split('@')[0];
    return userId === currentUserId ? 'You' : 'Someone';
  };

  // HOUP-837: the Updates timeline (pick 3, mock values: 12px dot with a 2px
  // ink ring, 13.5px text, 11.5px "name · date"). Same as the web component.
  const timeline = loading ? (
    <View className="items-center py-3">
      <ActivityIndicator />
    </View>
  ) : loadFailed ? (
    <LoadFailed message="Couldn't load updates" onRetry={reload} />
  ) : comments.length === 0 ? (
    <Text className="px-1 text-caption text-muted-foreground">No updates yet.</Text>
  ) : (
    <View className="px-1">
      {comments.map((comment) => (
        <View
          key={comment.id}
          className="flex-row gap-2.5 rounded-lg py-2"
          style={
            glowing && comment.id === highlightId
              ? { backgroundColor: MENTION_LOOK.glow, boxShadow: `0 0 0 3px ${MENTION_LOOK.glowRing}` }
              : undefined
          }
        >
          <View
            className="mt-1 h-3 w-3 rounded-full border-2 border-foreground"
            style={{ backgroundColor: writtenWhileWaiting(comment, waitingSince) ? sunDot : skyDot }}
          />
          <View className="min-w-0 flex-1">
            <Text className="text-[13.5px] leading-[19px] text-foreground">
              {mentionSegments(comment.content, mentionedNames(comment.mentions, memberProfiles)).map((seg, i) =>
                seg.mention ? (
                  <Text key={i} className="font-bold" style={{ backgroundColor: MENTION_LOOK.tag, borderRadius: 5 }}>
                    {seg.text}
                  </Text>
                ) : (
                  seg.text
                ),
              )}
            </Text>
            <Text className="text-[11.5px] text-muted-foreground">
              {firstName(comment.user_id)} · {commentDateLabel(comment.created_at)}
            </Text>
          </View>
          {comment.user_id === currentUserId && (
            <Pressable
              onPress={() => void removeComment(comment.id)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Delete update"
            >
              <Trash2 size={12} className="text-muted-foreground" />
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );

  const card = (comment: EntityComment) => {
    const avatar = memberProfiles[comment.user_id]?.avatar ?? null;
    const name = getDisplayName(comment.user_id);
    const isNew = isNewComment(comment, newSince, currentUserId);
    const glow = glowing && comment.id === highlightId;
    return (
    <View
      
      className={cn('bg-card px-3 py-2.5', isNew ? 'border-foreground' : 'border-border')}
      style={[
        {
          borderRadius: COMMENT_LOOK.cardRadius,
          borderWidth: isNew ? 2 : 1.5,
        },
        glow && {
          backgroundColor: MENTION_LOOK.glow,
          boxShadow: `0 0 0 3px ${MENTION_LOOK.glowRing}`,
        },
      ]}
    >
      {/* A new comment: the pink at 18% over the card. */}
      {isNew && !glow && (
        <View
          pointerEvents="none"
          className="absolute inset-0"
          style={{
            backgroundColor: COMMENT_LOOK.newFill,
            borderRadius: COMMENT_LOOK.cardRadius - 2,
          }}
        />
      )}
      <View className="mb-1.5 flex-row items-center gap-2">
        {avatar ? (
          <CachedImage
            uri={avatar}
            className="rounded-full border-foreground"
            style={{
              width: COMMENT_LOOK.avatar,
              height: COMMENT_LOOK.avatar,
              borderWidth: 1.5,
            }}
          />
        ) : (
          <View
            className="items-center justify-center rounded-full border-foreground bg-muted"
            style={{
              width: COMMENT_LOOK.avatar,
              height: COMMENT_LOOK.avatar,
              borderWidth: 1.5,
            }}
          >
            <Text className="text-[10px] font-extrabold uppercase text-foreground">{name.charAt(0)}</Text>
          </View>
        )}
        <Text className="text-[13px] font-bold text-foreground">{name}</Text>
        {isNew && (
          <View
            className="rounded-full border-foreground px-1.5"
            style={{
              backgroundColor: COMMENT_LOOK.pink,
              borderWidth: 1.5,
            }}
          >
            <Text className="text-[10px] font-extrabold" style={{ color: COMMENT_LOOK.sendInk }}>
              New
            </Text>
          </View>
        )}
        <Text className="ml-auto text-caption text-muted-foreground">{timeAgo(comment.created_at)}</Text>
        {comment.user_id === currentUserId && (
          <Pressable
            onPress={() => void removeComment(comment.id)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Delete comment"
          >
            <Trash2 size={12} className="text-muted-foreground" />
          </Pressable>
        )}
      </View>
      <Text className="pl-7 text-body text-foreground">
        {mentionSegments(comment.content, mentionedNames(comment.mentions, memberProfiles)).map((seg, i) =>
          seg.mention ? (
            <Text
              key={i}
              className="font-bold text-foreground"
              style={{
                backgroundColor: MENTION_LOOK.tag,
                borderRadius: 5,
              }}
            >
              {seg.text}
            </Text>
          ) : (
            seg.text
          ),
        )}
      </Text>
    </View>
    );
  };

  const list = noun === 'update' ? (
    <>
      {timeline}
      {error && <Text className="mt-2 text-caption text-destructive">{error}</Text>}
    </>
  ) : (
    <>
      {loading ? (
        <View className="items-center py-4">
          <ActivityIndicator />
        </View>
      ) : loadFailed ? (
        <LoadFailed message="Couldn't load comments" onRetry={reload} />
      ) : comments.length === 0 ? (
        <Text className="py-2 text-center text-caption text-muted-foreground">
          No comments yet. Be the first to add one.
        </Text>
      ) : (
        <Animated.View className="gap-2" style={send.shiftStyle}>
          {ordered.map((comment) => (
            <CommentMotionRow
              key={commentKey(comment)}
              rowKey={commentKey(comment)}
              comment={comment}
              state={send.state}
            >
              {card(comment)}
            </CommentMotionRow>
          ))}
        </Animated.View>
      )}

      {error && <Text className="mt-2 text-caption text-destructive">{error}</Text>}
    </>
  );
  const box = (
    <View className="relative z-10 mt-3.5">
      {/* The @ list floats above the box, as in the mock, so the box never
            moves down under the keyboard while you pick. */}
      {draft.open && (
        <View className={pinBox ? 'mb-2' : 'absolute inset-x-0 bottom-full mb-2'}>
          <MentionList label={`Can see this ${itemLabel}`} people={draft.suggestions} onPick={pick} />
        </View>
      )}
      <View className="flex-row items-center gap-2">
        <View onLayout={send.onBoxLayout} className="flex-1">
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={(next) =>
            // Keyboards send the text and the selection in either order: put
            // the caret after the changed part, so @ typed mid-text still opens the list.
            draft.setText(next, next === text ? draft.caret : caretAfterEdit(text, next))
          }
          selection={place}
          onSelectionChange={(e) => {
            draft.setCaret(e.nativeEvent.selection.end);
            if (place) setPlace(undefined);
          }}
          placeholder={noun === 'update' ? 'Add an update' : 'Add a comment…'}
          accessibilityLabel={noun === 'update' ? 'Add an update' : 'Add a comment'}
          className="rounded-full border-foreground bg-card px-4 text-body text-foreground placeholder:text-muted-foreground"
          style={{ height: COMMENT_LOOK.box, borderWidth: 2 }}
          onSubmitEditing={handleSubmit}
          returnKeyType="send"
        />
        </View>
        <Animated.View style={send.pressStyle}>
        <Pressable
          onPressIn={send.pressIn}
          onPress={handleSubmit}
          accessibilityRole="button"
          accessibilityLabel={`Post ${noun}`}
          accessibilityState={{ disabled: !text.trim() }}
          className="items-center justify-center"
          style={[sendSticker, { width: COMMENT_LOOK.box, height: COMMENT_LOOK.box }]}
        >
          <Send size={18} strokeWidth={2.4} color={COMMENT_LOOK.sendInk} />
        </Pressable>
        </Animated.View>
      </View>
    </View>
  );

  if (pinBox) {
    return (
      <View className={cn('shrink', className)}>
        <BottomSheetScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          className="shrink"
          onScrollEndDrag={onScrollEnd}
          onMomentumScrollEnd={onScrollEnd}
          onLayout={holdEnd}
          onContentSizeChange={() => {
            holdEnd();
            if (opened.current || loading || highlightId) return;
            opened.current = true;
            toEnd();
          }}
        >
          {list}
        </BottomSheetScrollView>
        {box}
      </View>
    );
  }
  return (
    <View className={className}>
      {list}
      {box}
    </View>
  );
}

/** The @ list over the comment box (pick page tag=A): who can see the item, or why nobody. */
function MentionList({
  label,
  people,
  onPick,
}: {
  label: string;
  people: MentionOption[];
  onPick: (p: MentionOption) => void;
}) {
  // The theme's own card shadow: Pop's hard ink offset by day, none on flat themes.
  const material = useThemeMaterial();
  return (
    <View
      className="overflow-hidden rounded-[14px] border-foreground bg-card"
      style={{ borderWidth: 2.5, boxShadow: material.cardShadow }}
    >
      {people.length === 0 ? (
        <Text className="px-3 py-2.5 text-body text-muted-foreground">{NO_ONE_TO_TAG}</Text>
      ) : (
        <>
          <Text className="px-3 pb-1 pt-2 text-caption text-muted-foreground">{label}</Text>
          {people.map((p, i) => (
            <Pressable
              key={p.userId ?? p.name}
              onPress={() => onPick(p)}
              accessibilityRole="button"
              accessibilityLabel={`Tag ${p.name}`}
              className="flex-row items-center gap-2 px-3 py-2"
              style={i === 0 ? { backgroundColor: MENTION_LOOK.activeRow } : undefined}
            >
              <View className="h-6 w-6 items-center justify-center rounded-full bg-muted">
                <Text className="text-[11px] font-bold uppercase text-muted-foreground">{p.name.charAt(0)}</Text>
              </View>
              <Text className="text-body font-medium text-foreground">{p.name}</Text>
            </Pressable>
          ))}
        </>
      )}
    </View>
  );
}
