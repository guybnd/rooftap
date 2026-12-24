"use client";

// The bell on a folder card whose next file expires soon (HOUP-1137, Guy's
// extra 5 of Dec 23 2026). It rings once for each date. Core FOLDER_BELL has
// the numbers. Phone twin: FolderBell in @homeup/ui.
import { useEffect, useRef } from "react";
import { FOLDER_BELL, folderBellTilt, ringsFolderBell } from "@homeup/core";
import { Bell } from "@/components/ui/icons";
import { prefersStillMotion } from "@/lib/still-motion";

const { size, right, top, glyph, swingMs, restMs, swings } = FOLDER_BELL;
/** One swing in steps close enough for a straight line between them. */
const SWING: Keyframe[] = Array.from({ length: 22 }, (_, i) => ({ rotate: `${folderBellTilt(i / 21)}deg` }));

export function FolderBell({ id, expires }: { id: string; expires: string }) {
  const bell = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (prefersStillMotion() || !ringsFolderBell(id, expires)) return;
    for (let i = 0; i < swings; i++) bell.current?.animate?.(SWING, { duration: swingMs, delay: i * (swingMs + restMs) });
  }, [id, expires]);
  return (
    <span ref={bell} className="folder-badge absolute grid place-items-center rounded-full" style={{ width: size, height: size, right, top, borderWidth: FOLDER_BELL.line }}>
      <Bell style={{ width: glyph, height: glyph }} strokeWidth={2.4} />
    </span>
  );
}
