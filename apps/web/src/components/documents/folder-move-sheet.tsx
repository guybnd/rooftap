'use client';

// Where to file a document or folder, in one step. The destinations are the
// sheet's own rows, indented as a tree, so one tap moves it: no dropdown
// inside the sheet. The current location carries a check, and "New folder"
// names one inline and files the item straight into it. A bottom sheet per
// Hearth M4; past a handful of folders it grows a search field so a deep tree
// doesn't have to be scrolled.

import { Check, Files, Folder, FolderPlus } from "@/components/ui/icons";
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ListGroup,
  ListItem,
  ListItemLeading,
  ListItemContent,
  ListItemTitle,
  ListItemMeta,
  ListItemTrailing,
} from '@/components/ui/list-item';
import { useFolderMoveSheet, type FolderDestination, type FolderMoveSheetProps } from '@homeup/core';
import { cn } from '@/lib/utils';

export function FolderMoveSheet(props: FolderMoveSheetProps) {
  const { open, onOpenChange, title, itemName } = props;
  const sheet = useFolderMoveSheet(props);

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      overlayClassName="bg-black/40"
      // Same finish as PortalChip's overflow sheet on phones; a centred card
      // on desktop, like ItemFormSheet, rather than a full-width strip.
      className={cn(
        'rounded-t-2xl border-t border-border bg-popover/95 text-popover-foreground shadow-2xl shadow-black/50 backdrop-blur-xl',
        'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border'
      )}
      handleClassName="sm:hidden"
    >
      {(contentRef) => (
        <>
          <div className="px-4 pb-2 pt-1 sm:pt-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{title}</p>
            {itemName && <p className="truncate text-sm text-foreground">{itemName}</p>}
          </div>

          {sheet.searchable && (
            <div className="px-4 pb-2">
              <Input
                value={sheet.query}
                onChange={(e) => sheet.setQuery(e.target.value)}
                placeholder="Search folders"
                aria-label="Search folders"
              />
            </div>
          )}

          <div ref={contentRef} className="max-h-[50vh] overflow-y-auto px-1.5">
            <ListGroup className="border-0 bg-transparent shadow-none" role="list" aria-label={title}>
              {sheet.rows.map((row) => (
                <DestinationRow key={row.id ?? 'root'} row={row} onPick={() => sheet.pick(row.id)} />
              ))}
              {sheet.rows.length === 0 && (
                <p className="px-3 py-4 text-xs text-muted-foreground">No matching folder</p>
              )}
            </ListGroup>
          </div>

          <div className="mx-4 my-1 h-px bg-border" />
          {sheet.naming ? (
            <form
              className="flex items-center gap-2 px-4 pb-2 pt-1"
              onSubmit={(e) => {
                e.preventDefault();
                sheet.create();
              }}
            >
              <Input
                value={sheet.name}
                onChange={(e) => sheet.setName(e.target.value)}
                placeholder="Folder name"
                aria-label="Folder name"
                autoFocus
                className="flex-1"
              />
              <Button type="submit" disabled={!sheet.canCreate}>
                Create and move
              </Button>
            </form>
          ) : (
            <div className="px-1.5">
              <ListItem asChild className="cursor-pointer rounded-lg hover:bg-muted/50">
                <button type="button" onClick={() => sheet.startNaming()} className="text-left">
                  <ListItemLeading>
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl">
                      <FolderPlus className="text-primary" />
                    </span>
                  </ListItemLeading>
                  <ListItemContent>
                    <ListItemTitle className="text-primary">New folder</ListItemTitle>
                  </ListItemContent>
                </button>
              </ListItem>
            </div>
          )}
        </>
      )}
    </BottomSheet>
  );
}

function DestinationRow({ row, onPick }: { row: FolderDestination; onPick: () => void }) {
  const { name, depth, path, root, current } = row;
  const Icon = root ? Files : Folder;
  return (
    <ListItem asChild className="cursor-pointer rounded-lg hover:bg-muted/50" role="listitem">
      <button
        type="button"
        onClick={onPick}
        aria-current={current ? 'location' : undefined}
        className="text-left"
        // Indent carries the tree; capped so a deep branch keeps its names.
        style={{ paddingLeft: 12 + Math.min(depth, 4) * 20 }}
      >
        {/* Neutral, like the folder rows on the page: the row is the
            control and the check marks where it is now (H2). */}
        <ListItemLeading>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Icon />
          </span>
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{name}</ListItemTitle>
          {path && <ListItemMeta>{path}</ListItemMeta>}
        </ListItemContent>
        {current && (
          <ListItemTrailing>
            <Check className="h-4 w-4 text-primary" />
          </ListItemTrailing>
        )}
      </button>
    </ListItem>
  );
}
