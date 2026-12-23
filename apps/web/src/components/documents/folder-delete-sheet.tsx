'use client';

// Deleting a folder (Hearth M4): what happens to the documents inside is an
// explicit choice. Left off, they go back to All documents; switched on, they
// are deleted with the folder, and that path asks once more before anything
// goes. Same finish as FolderMoveSheet. Mobile twin: FolderDeleteSheet in
// apps/mobile/src/components/documents/folder-ui.tsx.

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

import { useFolderDeleteSheet, type FolderDeleteSheetProps } from '@homeup/core';
export function FolderDeleteSheet(props: FolderDeleteSheetProps) {
  const { open, onOpenChange, folderName, documentCount } = props;
  const sheet = useFolderDeleteSheet(props);

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      overlayClassName="bg-black/40"
      className={cn(
        'rounded-t-2xl border-t border-border bg-popover/95 text-popover-foreground shadow-2xl shadow-black/50 backdrop-blur-xl',
        'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border'
      )}
      handleClassName="sm:hidden"
    >
      <div className="space-y-3 px-4 pb-2 pt-1 sm:pt-4">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Delete folder</p>
          <p className="truncate text-sm text-foreground">{folderName}</p>
        </div>
        {documentCount > 0 ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-muted/40 px-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-foreground">{sheet.switchLabel}</span>
              <span className="block text-xs text-muted-foreground">
                {sheet.switchNote}
              </span>
            </span>
            <Switch checked={sheet.withDocuments} onChange={sheet.setWithDocuments} label={sheet.switchLabel} />
          </label>
        ) : (
          <p className="text-xs text-muted-foreground">This folder has no documents in it.</p>
        )}
        {/* E4: destructive is danger text, never a fill. */}
        <Button variant="outline" className="w-full text-destructive hover:text-destructive" onClick={() => void sheet.submit()}>
          {sheet.submitLabel}
        </Button>
      </div>
    </BottomSheet>
  );
}
