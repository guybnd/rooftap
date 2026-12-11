"use client";

// HOUP-893 (row comments, unread B): Home's "New comments" card. Each item
// with comments by others that you have not opened since shows one line:
// who wrote last, the item and the comment. A tap opens the item's comments
// sheet, which marks them read, so the line goes. Phone twin: @homeup/ui
// NewCommentsCard.
import { useMemo } from "react";
import { COMMENT_LOOK, openCommentsSheet, useUnreadComments, type UnreadComments } from "@homeup/core";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import { ListGroup } from "@/components/ui/list-item";

/** Catch up when the tab comes back into view. */
function onWindowReturn(refresh: () => void): () => void {
  const run = () => {
    if (document.visibilityState === "visible") refresh();
  };
  document.addEventListener("visibilitychange", run);
  window.addEventListener("focus", run);
  return () => {
    document.removeEventListener("visibilitychange", run);
    window.removeEventListener("focus", run);
  };
}

export function NewCommentsCard({ groupId }: { groupId: string | null | undefined }) {
  const supabase = useMemo(() => createClient(), []);
  const { memberProfiles } = useDataCache();
  const { items } = useUnreadComments(supabase, groupId, onWindowReturn);
  if (items.length === 0) return null;
  const open = (i: UnreadComments) =>
    openCommentsSheet({ kind: i.kind, entityId: i.entityId, title: i.title, privacy: i.privacy });
  const nameOf = (id: string) => memberProfiles[id]?.name ?? memberProfiles[id]?.email?.split("@")[0] ?? "Someone";
  return (
    // The theme's own card (ListGroup), as Home's other cards.
    <ListGroup aria-label="New comments">
      <div className="px-3 py-2.5">
      <div className="flex items-center gap-2 text-sm font-extrabold text-foreground">
        <span
          aria-hidden
          className="h-2.5 w-2.5 rounded-full border-[1.5px] border-foreground"
          style={{ backgroundColor: COMMENT_LOOK.pink }}
        />
        New comments
        <span className="ml-auto text-xs font-bold tabular-nums text-muted-foreground">{items.length}</span>
      </div>
      <ul className="mt-2 flex flex-col gap-1.5">
        {items.map((i) => {
          const who = nameOf(i.lastUserId);
          return (
            <li key={`${i.kind}:${i.entityId}`}>
              <button
                type="button"
                onClick={() => open(i)}
                aria-label={`${i.title}: ${who} wrote ${i.lastContent}`}
                className="flex w-full min-w-0 items-center gap-2 text-left text-[13px] text-foreground"
              >
                <span
                  aria-hidden
                  className="flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-foreground bg-muted text-[10px] font-extrabold uppercase"
                  style={{ width: COMMENT_LOOK.avatar, height: COMMENT_LOOK.avatar }}
                >
                  {who.charAt(0)}
                </span>
                <span className="min-w-0 truncate">
                  <b>{i.title}</b> · {i.lastContent}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      </div>
    </ListGroup>
  );
}
