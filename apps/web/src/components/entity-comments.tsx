"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Send, Trash2, Loader2 } from "lucide-react";
import {
  MENTION_LOOK,
  NO_ONE_TO_TAG,
  mentionSegments,
  mentionedNames,
  taggablePeople,
  timeAgo,
  useEntityComments,
  useMentionDraft,
  useModules,
  type CommentItemPrivacy,
  type MentionOption,
} from "@homeup/core";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";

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
}: EntityCommentsProps) {
  const { memberProfiles, currentUserId } = useDataCache();
  const supabase = createClient();
  const target = useMemo(() => ({ table, fkColumn, entityId }), [table, fkColumn, entityId]);
  const { comments, loading, submitting, error, addComment, removeComment } = useEntityComments(
    supabase,
    target,
    currentUserId,
    onChanged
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.text.trim();
    if (!content) return;
    const mentions = draft.mentions;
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
      e.preventDefault();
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

  return (
    <div className="space-y-3">
      {draft.open && (
        <MentionList
          label={`Can see this ${itemLabel}`}
          people={draft.suggestions}
          active={Math.min(active, Math.max(0, draft.suggestions.length - 1))}
          onPick={pick}
        />
      )}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={draft.text}
          onChange={(e) => draft.setText(e.target.value, e.target.selectionEnd ?? e.target.value.length)}
          onSelect={(e) => draft.setCaret(e.currentTarget.selectionEnd ?? draft.text.length)}
          onKeyDown={onKeyDown}
          placeholder="Add a comment... (Enter to send)"
          className="flex-1 bg-muted border border-border rounded px-3 py-2 text-sm text-foreground placeholder-muted-foreground"
          disabled={submitting}
          role={canTag ? "combobox" : undefined}
          aria-expanded={canTag ? draft.open : undefined}
          aria-controls={draft.open ? "comment-mentions" : undefined}
        />
        <button
          type="submit"
          disabled={submitting || !draft.text.trim()}
          className="bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground px-3 py-2 rounded text-sm flex items-center gap-1.5 transition-colors"
        >
          <Send className="h-4 w-4" />
          Post
        </button>
      </form>

      {error && <p className="text-xs text-destructive">{error}</p>}

      {loading ? (
        <div className="flex items-center justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : comments.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-2">
          No comments yet. Be the first to add one.
        </p>
      ) : (
        <div className="space-y-2">
          {comments.map((comment) => {
            const avatar = getAvatar(comment.user_id);
            const name = getDisplayName(comment.user_id);
            const glow = glowing && comment.id === highlightId;
            return (
              <div
                key={comment.id}
                data-comment-id={comment.id}
                className="rounded border border-border bg-muted/30 px-3 py-2 group hover:bg-muted/50 transition-[background-color,box-shadow] duration-700"
                style={glow ? { backgroundColor: MENTION_LOOK.glow, boxShadow: `0 0 0 3px ${MENTION_LOOK.glowRing}` } : undefined}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    {avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatar}
                        alt=""
                        className="h-5 w-5 rounded-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="h-5 w-5 rounded-full bg-muted flex items-center justify-center text-[10px] font-bold text-muted-foreground uppercase">
                        {name.charAt(0)}
                      </span>
                    )}
                    <span className="text-xs font-medium text-foreground">{name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{timeAgo(comment.created_at)}</span>
                    {comment.user_id === currentUserId && (
                      <button
                        onClick={() => void removeComment(comment.id)}
                        className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive p-0.5"
                        aria-label="Delete comment"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap pl-7">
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
    <div className="overflow-hidden rounded-[14px] border-[2.5px] border-foreground bg-card shadow-[4px_4px_0_var(--foreground)]">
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
