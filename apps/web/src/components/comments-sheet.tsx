"use client";

// HOUP-892 (row comments, peek A): the one comments sheet over any list. A row
// calls core openCommentsSheet(); this host, mounted once in the app shell,
// shows the item's name, its comments and the comment box. Close it and you
// are where you were. Phone twin: @homeup/ui CommentsSheet.
import { useEffect, useMemo, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  closeCommentsSheet,
  closeCommentsSheetOnLeave,
  commentsSheetCaption,
  commentsSheetSource,
  useCommentsRead,
  useCommentsSheet,
  type CommentsSheetTarget,
} from "@homeup/core";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { EntityComments } from "@/components/entity-comments";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";

const SHEET =
  "flex max-h-[88dvh] flex-col rounded-t-[26px] border-t-[2.5px] border-foreground bg-background px-4 pb-[max(22px,env(safe-area-inset-bottom))] pt-2.5 text-foreground shadow-[0_-4px_0_var(--foreground)] sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[26px] sm:border-[2.5px] sm:pt-4";

export function CommentsSheetHost() {
  const open = useCommentsSheet();
  // Keep drawing the last item while the sheet slides away.
  const last = useRef(open);
  if (open) last.current = open;
  const target = open ?? last.current;
  // The sheet showing when this page rendered.
  const shown = useRef(open);
  shown.current = open;
  // Focus lands on the title, as in the mock: the box waits for a tap, so a
  // phone keyboard does not cover the comments the sheet opened to show.
  const titleRef = useRef<HTMLHeadingElement>(null);
  // A sheet left open does not follow you to another page.
  // (Not on the first run: a push link may have just opened it.)
  const pathname = usePathname();
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    // Only a sheet that was already showing: a push link may have opened
    // a new one in this same render.
    // A push's sheet stays (core closeCommentsSheetOnLeave).
    closeCommentsSheetOnLeave(shown.current, pathname);
  }, [pathname]);
  return (
    <BottomSheet
      open={!!open}
      onOpenChange={(next) => {
        if (!next) closeCommentsSheet();
      }}
      overlayClassName="bg-black/35"
      className={SHEET}
      handleClassName="sm:hidden"
      popupProps={{ "aria-label": target ? `Comments on ${target.title}` : "Comments", initialFocus: titleRef }}
    >
      {(contentRef) =>
        target && (
          <div className="flex min-h-0 flex-1 flex-col pb-1 pt-4 sm:pt-0">
            <p className="text-xs font-semibold text-muted-foreground">{commentsSheetCaption(target.kind)}</p>
            <h2 ref={titleRef} tabIndex={-1} className="mb-3 mt-0.5 font-heading text-[22px] font-black leading-tight text-foreground outline-none">
              {target.title}
            </h2>
            <SheetComments key={`${target.kind}:${target.entityId}`} target={target} listRef={contentRef} />
          </div>
        )
      }
    </BottomSheet>
  );
}

/** The item's comments, marking what is new since I last opened them (HOUP-893). */
function SheetComments({ target, listRef }: { target: CommentsSheetTarget; listRef: (el: HTMLElement | null) => void }) {
  const { currentUserId } = useDataCache();
  const supabase = useMemo(() => createClient(), []);
  const read = useCommentsRead(supabase, currentUserId, target.kind, target.entityId);
  return (
    <EntityComments
      {...commentsSheetSource(target)}
      onChanged={target.onChanged}
      privacy={target.privacy}
      highlightId={target.highlightId}
      newSince={read.since}
      onArrived={read.onArrived}
      pinBox
      listRef={listRef}
    />
  );
}
