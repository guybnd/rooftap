'use client';

// The Documents explorer's sidebar (wide web): views across every file, then
// the folder tree. A folder opens on click, its chevron folds it, and a
// right-click gives its menu. Documents dragged from the file table onto a
// folder are filed there. The phone browses the same folders a level at a
// time (folder-ui.tsx).

import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Clock, Files, FolderPlus, Lock, TriangleAlert } from "@/components/ui/icons";
import { folderAncestorIds, folderFace, folderTreeRows, MY_FILES_VIEW, type DocumentFolder } from '@homeup/core';
import { FolderPicture } from '@/components/ui/folder-picture';
import { useDocumentDrop } from './document-drop';
import { useFolderMenu } from './folder-cards';
import { cn } from '@/lib/utils';

export type ExplorerView = 'folder' | 'soon' | 'expired';

const NODE =
  'group flex h-9 w-full min-w-0 items-center gap-2 rounded-xl pr-2.5 text-left text-sm outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/50';

export function FolderTree({
  folders,
  documents,
  folderId,
  view,
  totalCount,
  soonCount,
  expiredCount,
  receivingFolderId,
  myFilesCount = 0,
  onOpenFolder,
  onView,
  onNewFolder,
  onEditFolder,
  onMoveFolder,
  onDeleteFolder,
  onDropDocument,
}: {
  folders: DocumentFolder[];
  documents: Array<{ folderId?: string | null }>;
  /** The open folder, null at the top level. */
  folderId: string | null;
  view: ExplorerView;
  totalCount: number;
  soonCount: number;
  expiredCount: number;
  receivingFolderId: string | null;
  /** HOUP-851: how many of your own Just me files there are. 0 hides "My files". */
  myFilesCount?: number;
  onOpenFolder: (id: string | null) => void;
  onView: (view: 'soon' | 'expired') => void;
  onNewFolder: () => void;
  onEditFolder: (folder: DocumentFolder) => void;
  onMoveFolder: (folder: DocumentFolder) => void;
  onDeleteFolder: (id: string) => void;
  onDropDocument: (docKey: string, folderId: string | null) => void;
}) {
  // Folded by default; the path to the open folder unfolds by itself.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  useEffect(() => {
    const ancestors = folderAncestorIds(folders, folderId);
    if (ancestors.length === 0) return;
    setExpanded((prev) => (ancestors.every((id) => prev.has(id)) ? prev : new Set([...prev, ...ancestors])));
  }, [folders, folderId]);
  const rows = useMemo(() => folderTreeRows(folders, documents, expanded), [folders, documents, expanded]);
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const menu = useFolderMenu({ onOpen: onOpenFolder, onEdit: onEditFolder, onMove: onMoveFolder, onDelete: onDeleteFolder });
  const rootDrop = useDocumentDrop(null, onDropDocument);
  const allOn = view === 'folder' && folderId === null;

  return (
    <nav aria-label="Folders" className="flex min-h-0 flex-col gap-0.5 overflow-y-auto px-3 py-5">
      <button
        type="button"
        onClick={() => onOpenFolder(null)}
        aria-current={allOn ? 'page' : undefined}
        {...rootDrop.handlers}
        className={cn(NODE, 'pl-2.5', allOn && 'bg-primary/10', rootDrop.over && 'bg-accent ring-2 ring-primary/50')}
      >
        <Files className={cn('h-4 w-4 shrink-0', allOn ? 'text-primary' : 'text-muted-foreground')} />
        <span className="min-w-0 flex-1 truncate text-foreground">All files</span>
        <span className="text-xs tabular-nums text-muted-foreground">{totalCount}</span>
      </button>
      {myFilesCount > 0 && (
        <button
          type="button"
          onClick={() => onOpenFolder(MY_FILES_VIEW)}
          aria-current={view === 'folder' && folderId === MY_FILES_VIEW ? 'page' : undefined}
          className={cn(NODE, 'pl-2.5', view === 'folder' && folderId === MY_FILES_VIEW && 'bg-primary/10')}
        >
          <Lock className={cn('h-4 w-4 shrink-0', view === 'folder' && folderId === MY_FILES_VIEW ? 'text-primary' : 'text-muted-foreground')} />
          <span className="min-w-0 flex-1 truncate text-foreground">My files</span>
          <span className="text-xs tabular-nums text-muted-foreground">{myFilesCount}</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => onView('soon')}
        aria-current={view === 'soon' ? 'page' : undefined}
        className={cn(NODE, 'pl-2.5', view === 'soon' && 'bg-primary/10')}
      >
        <Clock className={cn('h-4 w-4 shrink-0', view === 'soon' ? 'text-primary' : 'text-muted-foreground')} />
        <span className="min-w-0 flex-1 truncate text-foreground">Expiring soon</span>
        <span className={cn('text-xs tabular-nums', soonCount > 0 ? 'text-warning' : 'text-muted-foreground')}>{soonCount}</span>
      </button>
      {expiredCount > 0 && (
        <button
          type="button"
          onClick={() => onView('expired')}
          aria-current={view === 'expired' ? 'page' : undefined}
          className={cn(NODE, 'pl-2.5', view === 'expired' && 'bg-primary/10')}
        >
          <TriangleAlert className={cn('h-4 w-4 shrink-0', view === 'expired' ? 'text-primary' : 'text-muted-foreground')} />
          <span className="min-w-0 flex-1 truncate text-foreground">Expired</span>
          <span className="text-xs tabular-nums text-destructive">{expiredCount}</span>
        </button>
      )}

      <h2 className="px-2.5 pb-1.5 pt-5 text-xs font-medium text-muted-foreground">Folders</h2>
      {rows.map((row) => (
        <FolderTreeNode
          key={row.folder.id}
          folder={row.folder}
          depth={row.depth}
          hasChildren={row.hasChildren}
          expanded={row.expanded}
          count={row.count}
          open={view === 'folder' && folderId === row.folder.id}
          receiving={receivingFolderId === row.folder.id}
          onOpen={() => onOpenFolder(row.folder.id)}
          onToggle={() => toggle(row.folder.id)}
          onContextMenu={menu.onContextMenu(row.folder)}
          onDropDocument={onDropDocument}
        />
      ))}
      <button
        type="button"
        onClick={onNewFolder}
        className={cn(NODE, 'pl-2.5 text-muted-foreground hover:text-foreground')}
      >
        <FolderPlus className="h-4 w-4 shrink-0" />
        New folder
      </button>
      {menu.menu}
    </nav>
  );
}

function FolderTreeNode({
  folder,
  depth,
  hasChildren,
  expanded,
  count,
  open,
  receiving,
  onOpen,
  onToggle,
  onContextMenu,
  onDropDocument,
}: {
  folder: DocumentFolder;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  count: number;
  open: boolean;
  receiving: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDropDocument: (docKey: string, folderId: string | null) => void;
}) {
  const drop = useDocumentDrop(folder.id, onDropDocument);

  return (
    <div
      onContextMenu={onContextMenu}
      {...drop.handlers}
      className={cn(
        'flex items-center rounded-xl transition-[background-color,transform] duration-[var(--motion-fast)]',
        open && 'bg-primary/10',
        (drop.over || receiving) && 'bg-accent ring-2 ring-primary/50',
        receiving && 'scale-[1.02]'
      )}
      style={{ paddingLeft: depth * 16 }}
    >
      {hasChildren ? (
        <button
          type="button"
          onClick={onToggle}
          aria-label={expanded ? `Fold ${folder.name}` : `Unfold ${folder.name}`}
          aria-expanded={expanded}
          className="flex h-9 w-6 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
        >
          <ChevronRight className={cn('h-3.5 w-3.5 transition-transform duration-[var(--motion-fast)]', expanded && 'rotate-90')} />
        </button>
      ) : (
        <span className="w-6 shrink-0" />
      )}
      <button
        type="button"
        onClick={onOpen}
        aria-current={open ? 'page' : undefined}
        className={cn(NODE, 'pl-1 hover:bg-transparent')}
      >
        <FolderPicture {...folderFace(folder)} size={32} filled={count > 0} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate text-foreground">{folder.name}</span>
        {count > 0 && <span className="text-xs tabular-nums text-muted-foreground">{count}</span>}
      </button>
    </div>
  );
}
