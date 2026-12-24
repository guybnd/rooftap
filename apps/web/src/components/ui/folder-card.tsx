"use client";

// A Documents folder as a card (HOUP-1128, Guy's pick C of Dec 23 2026): the
// folder's own colour, its picture, its name and one line of what it holds.
// Phone twin, with the same numbers: FolderCard in @homeup/ui.
import type { ComponentProps } from "react";
import { folderCardLine, isPopTheme, type FolderFace } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { DRAG_HANDLE } from "@/components/ui/folder-drag";
import { FolderBell } from "@/components/ui/folder-bell";
import { FolderPlaceLine, FolderPlacePicture } from "@/components/ui/folder-motion";
import { useFolderPaint } from "@/components/ui/folder-picture";
import { stickerAttrs } from "@/components/ui/sticker";
import { cn } from "@/lib/utils";

export interface FolderCardProps extends FolderFace, Omit<ComponentProps<"button">, "id" | "name" | "children"> {
  /** The folder's id: files over the card open its picture. */
  id: string;
  name: string;
  /** What it holds: "4 documents", or the file that `expires` next. */
  line: string;
  /** The day that file expires (HOUP-1137). */
  expires?: string;
  /** Something is in it, so its picture shows paper. */
  filled: boolean;
}

export function FolderCard({ id, icon, colour, name, line, expires, filled, className, style, ...props }: FolderCardProps) {
  const { theme } = useTheme();
  const pop = isPopTheme(theme);
  const paint = useFolderPaint(colour);
  return (
    <button
      type="button"
      aria-label={`${name}, folder, ${line}`}
      {...DRAG_HANDLE}
      {...props}
      {...stickerAttrs({ drop: "l", dropColor: paint.drop }, cn("flex min-h-[57px] w-full min-w-0 items-center gap-2.5 rounded-[16px_19px_15px_18px] p-2.5 text-left", !paint.text && "text-foreground", className), {
        backgroundColor: paint.fill,
        ...(pop ? { border: `2.5px solid ${paint.ink}` } : null),
        ...(paint.text ? { color: paint.text } : null),
        ...style,
      })}
    >
      <span className="relative shrink-0">
        <FolderPlacePicture place={`p:${id}`} icon={icon} colour={colour} size={38} filled={filled} />
        {expires && <FolderBell id={id} expires={expires} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold leading-[18px]">{name}</span>
        <FolderPlaceLine place={`p:${id}`} line={folderCardLine({ line, expires })} className="text-[12.5px] leading-[17px] tabular-nums opacity-80" />
      </span>
    </button>
  );
}
