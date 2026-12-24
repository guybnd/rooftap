'use client';

// Deleting a folder (Hearth M4): what happens to the documents inside is an
// explicit choice. Left off, they go back to All documents; switched on, they
// are deleted with the folder, and that path asks once more before anything
// goes. Same finish as FolderMoveSheet. Mobile twin: FolderDeleteSheet in
// apps/mobile/src/components/documents/folder-ui.tsx.

import { CardSheet } from '@/components/ui/card-sheet';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

import { useFolderDeleteSheet, type FolderDeleteSheetProps } from '@homeup/core';
export function FolderDeleteSheet(props: FolderDeleteSheetProps) {
  const { open, onOpenChange, folderName, documentCount } = props;
  const sheet = useFolderDeleteSheet(props);

  return (
    <CardSheet open={open} onOpenChange={onOpenChange}>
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
    </CardSheet>
  );
}
