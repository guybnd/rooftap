"use client";

// A sheet that lists what was changed for you, with an Undo on each row
// (HOUP-1133, HOUP-1196, Guy's pick tidy B of Dec 23 2026). The page passes the
// rows and what Undo does. Phone twin: undo-list-sheet.tsx in @homeup/ui.
import type { UndoListSheetProps, UndoRow } from "@homeup/core";
import { Button } from "@/components/ui/button";
import { CardSheet } from "@/components/ui/card-sheet";
import { ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from "@/components/ui/list-item";
import { cn } from "@/lib/utils";

function Row({ row, onUndo }: { row: UndoRow; onUndo: () => void }) {
  return (
    <ListItem className="items-center px-0">
      <ListItemLeading>{row.lead}</ListItemLeading>
      <ListItemContent className={cn(row.undone && "opacity-50")}>
        <ListItemTitle className="truncate">{row.title}</ListItemTitle>
        <ListItemMeta className="truncate">{row.meta}</ListItemMeta>
      </ListItemContent>
      <ListItemTrailing>
        <Button variant="outline" size="sm" disabled={row.undone} aria-label={`Undo ${row.title}`} onClick={onUndo}>
          {row.undone ? "Undone" : "Undo"}
        </Button>
      </ListItemTrailing>
    </ListItem>
  );
}

export function UndoListSheet({ open, title, rows, onUndo, onClose, more }: UndoListSheetProps) {
  return (
    <CardSheet open={open} onOpenChange={(next) => !next && onClose()}>
      {(contentRef) => (
        <div className="px-4 pb-2 pt-1 sm:p-5">
          <h2 className="mb-2 font-heading text-lg">{title}</h2>
          <div ref={contentRef} className="-mr-1 max-h-[55vh] overflow-y-auto pr-1">
            <div className="divide-y border-t">
              {rows.map((row) => (
                <Row key={row.id} row={row} onUndo={() => onUndo(row.id)} />
              ))}
            </div>
          </div>
          <div className="mt-3 flex gap-2.5">
            {more && (
              <Button variant="outline" className="h-[42px] flex-1" onClick={more.run}>
                {more.label}
              </Button>
            )}
            <Button className="h-[42px] flex-1" onClick={onClose}>
              Good
            </Button>
          </div>
        </div>
      )}
    </CardSheet>
  );
}
