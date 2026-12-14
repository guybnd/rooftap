"use client";

// HOUP-894 (row comments, badge B): the line under a row with comments. It
// shows the newest comment ("Noa: Monday works"), pink with a dot while it has
// comments you have not opened, grey with "+N" once read. A tap opens the
// item's comments sheet. Phone twin: @homeup/ui CommentLine.
import { COMMENT_LOOK } from "@homeup/core";
import { cn } from "@/lib/utils";

export interface CommentLineProps {
  name: string;
  text: string;
  /** How many comments beyond the one shown. */
  more: number;
  unread: boolean;
  onOpen: () => void;
  className?: string;
}

export function CommentLine({ name, text, more, unread, onOpen, className }: CommentLineProps) {
  return (
    <button
      type="button"
      data-comment-line=""
      data-unread={unread || undefined}
      onClick={(e) => {
        // The row under the line has its own tap.
        e.stopPropagation();
        onOpen();
      }}
      // A row's own Enter or Space opens the row: keep the line's keys for the line.
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") e.stopPropagation();
      }}
      aria-label={`${unread ? "New comment. " : ""}${name}: ${text}. Open comments`}
      className={cn("mt-1.5 flex w-full min-w-0 items-center gap-[7px] rounded-[10px] px-2 py-[5px] text-left", className)}
      style={{
        border: `1.5px solid ${unread ? "var(--foreground)" : "transparent"}`,
        background: unread
          ? `color-mix(in srgb, ${COMMENT_LOOK.pink} ${COMMENT_LOOK.lineFillPct}%, var(--card))`
          : "color-mix(in srgb, var(--muted) 60%, transparent)",
      }}
    >
      <span
        aria-hidden
        className="flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-foreground bg-muted text-[10px] font-extrabold uppercase text-foreground"
        style={{ width: COMMENT_LOOK.avatar, height: COMMENT_LOOK.avatar }}
      >
        {name.charAt(0)}
      </span>
      <span className={cn("min-w-0 truncate text-[12.5px] text-foreground", unread && "font-bold")}>
        <b>{name}:</b> {text}
      </span>
      {unread ? (
        <span
          aria-hidden
          className="ml-auto h-[9px] w-[9px] shrink-0 rounded-full border-[1.5px] border-foreground"
          style={{ backgroundColor: COMMENT_LOOK.pink }}
        />
      ) : more > 0 ? (
        <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">+{more}</span>
      ) : null}
    </button>
  );
}
