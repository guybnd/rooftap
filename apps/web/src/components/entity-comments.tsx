"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Send, Trash2, Loader2 } from "@/components/ui/icons";
import {
  COMMENT_LOOK,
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
  useModules,
  writtenWhileWaiting,
  type CommentItemPrivacy,
  type MentionOption,
} from "@homeup/core";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import { LoadFailed } from "@/components/load-failed";
import { stickerAttrs } from "@/components/ui/sticker";
import { useCommentSendMotion } from "@/components/comment-send-motion";

interface EntityCommentsProps {
  /** Comments table, e.g. "setup_item_comments" or "household_task_comments" */
  table: string;
  /** Foreign-key column on that table, e.g. "setup_item_id" or "household_task_id" */
  fkColumn: string;
  /** The parent entity's id */
  entityId: string;
  onChanged?: () => void;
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
  /** With pinBox: the scrolling list's element, for the sheet's drag-to-close. */
  listRef?: (el: HTMLElement | null) => void;
  /**
   * HOUP-837: "update" draws the Updates timeline of the admin-info pick
   * (a dot, the text, "name · date", newest first) under to-dos and policies.
   */
  noun?: "comment" | "update";
  /** The item waits on someone since then: updates written since wear the Waiting on yellow. */
  waitingSince?: string | null;
}

// HOUP-123: load/add/delete state moved to @homeup/core's useEntityComments
// (shared with the native EntityComments in @homeup/ui) — this component now
// owns markup only. HOUP-876: @ tags, with the draft in core useMentionDraft
// (shared with the phone) and the rules in core mentions.ts.
export function EntityComments({
  table,
  fkColumn,
  entityId,
  onChanged,
  privacy,
  itemLabel = "item",
  highlightId,
  newSince,
  onArrived,
  pinBox = false,
  listRef,
  noun = "comment",
  waitingSince,
}: EntityCommentsProps) {
  const { memberProfiles, currentUserId } = useDataCache();
  const supabase = createClient();
  const target = useMemo(() => ({ table, fkColumn, entityId }), [table, fkColumn, entityId]);
  const { comments, loading, submitting, error, loadFailed, reload, addComment, removeComment } = useEntityComments(
    supabase,
    target,
    currentUserId,
    onChanged,
    onArrived
  );
  const canTag = useModules().server("comments.mentions");
  const people = useMemo(
    () => taggablePeople(privacy ?? {}, memberProfiles, currentUserId),
    [privacy?.private, privacy?.owner, memberProfiles, currentUserId] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const draft = useMentionDraft(people, canTag, !!privacy?.private);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const glowing = useGlow(highlightId, !loading && comments.some((c) => c.id === highlightId));
  // HOUP-920: oldest first, the newest by the box, and the send move.
  const ordered = useMemo(() => commentsOldestFirst(comments), [comments]);
  const motion = useCommentSendMotion(comments);
  const sendRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // One stable ref: the sheet's drag listeners hang on it and must not reset each render.
  const setScrollEl = useCallback(
    (el: HTMLDivElement | null) => {
      scrollRef.current = el;
      listRef?.(el);
    },
    [listRef]
  );
  // The sheet opens on the newest comment, by the box, unless a push asks for one.
  useEffect(() => {
    if (pinBox && !loading && !highlightId && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [pinBox, loading, highlightId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.text.trim();
    if (!content) return;
    const mentions = draft.mentions;
    motion.pressSend(inputRef.current, sendRef.current);
    draft.setText("");
    const ok = await addComment(content, mentions);
    if (!ok) draft.setText(content);
  };

  const pick = (person: MentionOption) => {
    const caret = draft.choose(person);
    setActive(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(caret, caret);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!draft.open || draft.suggestions.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = draft.suggestions.length;
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(draft.suggestions[Math.min(active, draft.suggestions.length - 1)]);
    } else if (e.key === "Escape") {
      // Close the @ list only, not the sheet around the box.
      e.preventDefault();
      e.stopPropagation();
      draft.dismiss();
    }
  };

  const getDisplayName = (userId: string) => {
    if (userId === currentUserId) return "You";
    const profile = memberProfiles[userId];
    if (profile?.name) return profile.name;
    if (profile?.email) return profile.email.split("@")[0];
    return "User";
  };

  const getAvatar = (userId: string) => {
    const profile = memberProfiles[userId];
    return profile?.avatar ?? null;
  };

  const form = (
    <div className="relative">
      {draft.open && (
        <div className={pinBox ? "mb-2" : "absolute inset-x-0 bottom-full z-10 mb-2"}>
          <MentionList
            label={`Can see this ${itemLabel}`}
            people={draft.suggestions}
            active={Math.min(active, Math.max(0, draft.suggestions.length - 1))}
            onPick={pick}
          />
        </div>
      )}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={draft.text}
          onChange={(e) => draft.setText(e.target.value, e.target.selectionEnd ?? e.target.value.length)}
          onSelect={(e) => draft.setCaret(e.currentTarget.selectionEnd ?? draft.text.length)}
          onKeyDown={onKeyDown}
          placeholder={noun === "update" ? "Add an update" : "Add a comment…"}
          aria-label={noun === "update" ? "Add an update" : "Add a comment"}
          className="min-w-0 flex-1 rounded-full border-2 border-foreground bg-card px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 text-foreground placeholder:text-muted-foreground"
          style={{ height: COMMENT_LOOK.box }}
          disabled={submitting}
          role={canTag ? "combobox" : undefined}
          aria-expanded={canTag ? draft.open : undefined}
          aria-controls={draft.open ? "comment-mentions" : undefined}
        />
        <button
          ref={sendRef}
          type="submit"
          disabled={submitting || !draft.text.trim()}
          aria-label={`Post ${noun}`}
          {...stickerAttrs(
            { drop: "s" },
            "inline-flex shrink-0 items-center justify-center rounded-full border-2 border-foreground",
            { width: COMMENT_LOOK.box, height: COMMENT_LOOK.box, backgroundColor: COMMENT_LOOK.send }
          )}
        >
          <Send className="h-[18px] w-[18px]" strokeWidth={2.4} color={COMMENT_LOOK.sendInk} />
        </button>
      </form>
    </div>
  );

  const firstName = (userId: string) => {
    const profile = memberProfiles[userId];
    if (profile?.name) return profile.name.split(/\s+/)[0];
    if (profile?.email) return profile.email.split("@")[0];
    return userId === currentUserId ? "You" : "Someone";
  };

  // HOUP-837: the Updates timeline (pick 3, mock values: 12px dot with a 2px
  // ink ring, 13.5px text, 11.5px "name · date").
  const timeline =
    loading ? (
      <div className="flex items-center justify-center py-3">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    ) : loadFailed ? (
      <LoadFailed message="Couldn't load updates" onRetry={reload} />
    ) : comments.length === 0 ? (
      <p className="px-1 py-1 text-xs text-muted-foreground">No updates yet.</p>
    ) : (
      <ol className="px-1">
        {comments.map((comment) => {
          const glow = glowing && comment.id === highlightId;
          return (
            <li
              key={comment.id}
              data-comment-id={comment.id}
              className="group flex gap-2.5 rounded-lg py-2 transition-[background-color,box-shadow] duration-700"
              style={glow ? { backgroundColor: MENTION_LOOK.glow, boxShadow: `0 0 0 3px ${MENTION_LOOK.glowRing}` } : undefined}
            >
              <span
                aria-hidden
                data-hue={writtenWhileWaiting(comment, waitingSince) ? "sun" : "sky"}
                style={{ backgroundColor: "var(--pop-tile, var(--hue-tile))" }}
                className="mt-1 size-3 flex-none rounded-full border-2 border-foreground"
              />
              <div className="min-w-0 flex-1 text-[13.5px] leading-[1.4] text-foreground">
                <p className="whitespace-pre-wrap">
                  {mentionSegments(comment.content, mentionedNames(comment.mentions, memberProfiles)).map((s, i) =>
                    s.mention ? (
                      <span key={i} className="rounded-[5px] px-[3px] font-bold" style={{ backgroundColor: MENTION_LOOK.tag }}>
                        {s.text}
                      </span>
                    ) : (
                      <span key={i}>{s.text}</span>
                    )
                  )}
                </p>
                <p className="text-[11.5px] text-muted-foreground">
                  {firstName(comment.user_id)} · {commentDateLabel(comment.created_at)}
                </p>
              </div>
              {comment.user_id === currentUserId && (
                <button
                  type="button"
                  onClick={() => void removeComment(comment.id)}
                  className="self-start p-0.5 text-muted-foreground opacity-100 transition-opacity hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100"
                  aria-label="Delete update"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </li>
          );
        })}
      </ol>
    );

  const list = noun === "update" ? (
    <>
      {timeline}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </>
  ) : (
    <>
      {loading ? (
        <div className="flex items-center justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : loadFailed ? (
        <LoadFailed message="Couldn't load comments" onRetry={reload} />
      ) : comments.length === 0 ? (
        <p className="py-2 text-center text-xs text-muted-foreground">
          No comments yet. Be the first to add one.
        </p>
      ) : (
        <div ref={motion.listRef} className="flex flex-col gap-2">
          {ordered.map((comment) => {
            const avatar = getAvatar(comment.user_id);
            const name = getDisplayName(comment.user_id);
            const glow = glowing && comment.id === highlightId;
            const isNew = isNewComment(comment, newSince, currentUserId);
            return (
              <div
                key={commentKey(comment)}
                data-comment-key={commentKey(comment)}
                data-comment-id={comment.id}
                data-new={isNew || undefined}
                className="group px-3 py-2.5 transition-[background-color,box-shadow] duration-700"
                style={{
                  borderRadius: COMMENT_LOOK.cardRadius,
                  border: isNew ? "2px solid var(--foreground)" : "1.5px solid var(--border)",
                  backgroundColor: isNew
                    ? `color-mix(in srgb, ${COMMENT_LOOK.pink} ${COMMENT_LOOK.newFillPct}%, var(--card))`
                    : "var(--card)",
                  ...(glow ? { backgroundColor: MENTION_LOOK.glow, boxShadow: `0 0 0 3px ${MENTION_LOOK.glowRing}` } : null),
                }}
              >
                <div className="mb-1.5 flex items-center gap-2">
                  {avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatar}
                      alt=""
                      className="shrink-0 rounded-full border-[1.5px] border-foreground object-cover"
                      style={{ width: COMMENT_LOOK.avatar, height: COMMENT_LOOK.avatar }}
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span
                      className="flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-foreground bg-muted text-[10px] font-extrabold uppercase text-foreground"
                      style={{ width: COMMENT_LOOK.avatar, height: COMMENT_LOOK.avatar }}
                    >
                      {name.charAt(0)}
                    </span>
                  )}
                  <span className="text-[13px] font-bold text-foreground">{name}</span>
                  {isNew && (
                    <span
                      className="rounded-full border-[1.5px] border-foreground px-1.5 text-[10px] font-extrabold"
                      style={{ backgroundColor: COMMENT_LOOK.pink, color: COMMENT_LOOK.sendInk }}
                    >
                      New
                    </span>
                  )}
                  <span className="ml-auto text-xs text-muted-foreground">{timeAgo(comment.created_at)}</span>
                  {comment.user_id === currentUserId && (
                    <button
                      onClick={() => void removeComment(comment.id)}
                      className="p-0.5 text-muted-foreground opacity-100 transition-opacity hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label="Delete comment"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <p className="whitespace-pre-wrap pl-7 text-sm text-foreground">
                  {mentionSegments(comment.content, mentionedNames(comment.mentions, memberProfiles)).map((s, i) =>
                    s.mention ? (
                      <span
                        key={i}
                        className="rounded-[5px] px-[3px] font-bold text-foreground"
                        style={{ backgroundColor: MENTION_LOOK.tag }}
                      >
                        {s.text}
                      </span>
                    ) : (
                      <span key={i}>{s.text}</span>
                    )
                  )}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </>
  );

  if (pinBox) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div ref={setScrollEl} className="min-h-0 flex-1 overflow-y-auto">
          {list}
        </div>
        <div className="mt-3.5 shrink-0">{form}</div>
      </div>
    );
  }
  return (
    <div>
      {list}
      <div className="mt-3.5">{form}</div>
    </div>
  );
}

/** The @ list over the comment box (pick page tag=A): who can see the item, or why nobody. */
function MentionList({
  label,
  people,
  active,
  onPick,
}: {
  label: string;
  people: MentionOption[];
  active: number;
  onPick: (person: MentionOption) => void;
}) {
  return (
    <div className="overflow-hidden rounded-[14px] border-[2.5px] border-foreground bg-card [box-shadow:var(--pop-drop-m)_0_0_var(--foreground)]">
      {people.length === 0 ? (
        <p className="px-3 py-2.5 text-sm text-muted-foreground">{NO_ONE_TO_TAG}</p>
      ) : (
        <>
          <p className="px-3 pb-1 pt-2 text-xs text-muted-foreground">{label}</p>
          <div id="comment-mentions" role="listbox" aria-label="Tag someone">
            {people.map((p, i) => (
              <button
                key={p.userId ?? p.name}
                type="button"
                role="option"
                aria-selected={i === active}
                // Keep the box focused, so typing carries on after a click.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(p)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-foreground"
                style={i === active ? { backgroundColor: MENTION_LOOK.activeRow } : undefined}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[11px] font-bold uppercase text-muted-foreground">
                  {p.name.charAt(0)}
                </span>
                {p.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** True for a moment after the highlighted comment shows, then false so it fades. */
function useGlow(highlightId: string | null | undefined, ready: boolean): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!highlightId || !ready) return;
    setOn(true);
    document.querySelector(`[data-comment-id="${CSS.escape(highlightId)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = setTimeout(() => setOn(false), MENTION_LOOK.glowMs);
    return () => clearTimeout(t);
  }, [highlightId, ready]);
  return on;
}
