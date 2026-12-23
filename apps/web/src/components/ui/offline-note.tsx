"use client";

// The web twin of packages/ui offline-note.tsx: what the missing connection
// means right here. It shows itself only while the server can't be reached.
import { useOfflineNote, type OfflineNoteAbout } from "@homeup/core";
import { WifiOffIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function OfflineNote({ about = "page", className }: { about?: OfflineNoteAbout; className?: string }) {
  const note = useOfflineNote(about);
  if (!note) return null;
  return (
    <span role="status" className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground", className)}>
      <WifiOffIcon className="h-3 w-3 shrink-0" />
      {note}
    </span>
  );
}
