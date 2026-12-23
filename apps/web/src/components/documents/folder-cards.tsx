"use client";

// The folder cards at the top of Documents (HOUP-1128, Guy's pick C of Dec 23
// 2026): two across on a phone's browser, three in the wide explorer, eight
// before "Show all". A click opens a folder; a right-click, a hold on touch or
// the button a mouse brings up gives its menu, and a document dropped on a card is filed inside.
// Which cards and what they say is core folderCards. Phone twin:
// FolderCardPair in the app's folder-ui.tsx.
import { useEffect, useRef, useState } from "react";
import { cappedFolderCards, folderCards, folderRowMenu, MY_FILES_VIEW, type DocumentFolder, type FolderCardFacts } from "@homeup/core";
import { Button } from "@/components/ui/button";
import { FolderCard } from "@/components/ui/folder-card";
import { MoreHorizontal } from "@/components/ui/icons";
import { useFolderPaint } from "@/components/ui/folder-picture";
import { useRowContextMenu } from "@/components/ui/row-context-menu";
import { useLongPress } from "@/hooks/use-long-press";
import { cn } from "@/lib/utils";
import { DocumentsSectionLabel, rowMotionClass } from "./folder-browser";
import { useDocumentDrop } from "./document-drop";

/** What a folder's menu does, on a card and in the explorer's tree. */
export interface FolderVerbs {
  /** Left out for the folder that is open already. */
  onOpen?: (id: string) => void;
  onEdit: (folder: DocumentFolder) => void;
  onMove: (folder: DocumentFolder) => void;
  onDelete: (id: string) => void;
}

/** One right-click menu for a whole set of folders, not one per folder. */
export function useFolderMenu({ onOpen, onEdit, onMove, onDelete }: FolderVerbs) {
  const at = useRef<DocumentFolder | null>(null);
  const menu = useRowContextMenu(() => {
    const folder = at.current;
    return folder && folderRowMenu(folder, { open: onOpen && (() => onOpen(folder.id)), edit: () => onEdit(folder), move: () => onMove(folder), remove: () => onDelete(folder.id) });
  });
  return {
    menu: menu.menu,
    onContextMenu: (folder: DocumentFolder) => (e: React.MouseEvent) => {
      at.current = folder;
      menu.onContextMenu(e);
    },
    openAt: (folder: DocumentFolder, x: number, y: number) => {
      at.current = folder;
      menu.openAt(x, y);
    },
  };
}

function Card({
  card,
  motion,
  onOpen,
  onContextMenu,
  onMenuAt,
  onDropDocument,
}: {
  card: FolderCardFacts;
  motion: "idle" | "leaving" | "receiving";
  onOpen: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onMenuAt?: (x: number, y: number) => void;
  onDropDocument: ((docKey: string, folderId: string | null) => void) | null;
}) {
  const { id, label, ...face } = card;
  const drop = useDocumentDrop(id, onDropDocument);
  const { ink, text } = useFolderPaint(face.colour);
  const pressed = useRef({ x: 0, y: 0 });
  const hold = useLongPress(() => onMenuAt?.(pressed.current.x, pressed.current.y), !!onMenuAt);
  return (
    <div
      data-folder={id}
      onContextMenu={onContextMenu}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return;
        pressed.current = { x: e.clientX, y: e.clientY };
        hold.handlers.onPointerDown(e);
      }}
      {...drop.handlers}
      className={cn("group relative min-w-0 select-none [-webkit-touch-callout:none]", rowMotionClass(motion), motion === "receiving" && "bg-transparent")}
    >
      <FolderCard
        {...face}
        aria-label={label ?? `${face.name}, folder, ${face.line}`}
        onClick={() => {
          if (!hold.consumeClick()) onOpen();
        }}
        className={cn(
          onMenuAt && "pointer-fine:pr-10",
          // An outline, not a ring: a ring is a shadow, and the card's own drop wins over it.
          drop.over && "outline-2 outline-offset-2 outline-primary",
        )}
      />
      {onMenuAt && (
        <button
          type="button"
          aria-label={`${face.name} actions`}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            onMenuAt(box.right, box.bottom);
          }}
          // It comes with a mouse over the card or the keyboard on it. Touch holds the card instead, so the name keeps the room.
          className="absolute right-1 top-1/2 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 pointer-fine:flex"
          style={{ color: text ?? ink }}
        >
          <MoreHorizontal className="size-4" />
        </button>
      )}
    </div>
  );
}

/** The open folder's own menu, as a button beside its name. */
export function FolderActionsButton({ folder, ...verbs }: FolderVerbs & { folder: DocumentFolder }) {
  const menu = useFolderMenu(verbs);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Folder actions"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          menu.openAt(folder, box.left, box.bottom);
        }}
      >
        <MoreHorizontal className="size-4" />
      </Button>
      {menu.menu}
    </>
  );
}

export function FolderCards({
  shown,
  folders,
  documents,
  myFiles,
  leavingKey,
  receivingId,
  newFolderId,
  folderToShow,
  onDropDocument,
  wide = false,
  ...verbs
}: Required<FolderVerbs> & {
  /** The folders of the open level. */
  shown: DocumentFolder[];
  folders: DocumentFolder[];
  documents: { folderId?: string | null }[];
  /** Your own Just me files when "My files" leads the cards, else 0 (HOUP-851). */
  myFiles: number;
  leavingKey: string | null;
  receivingId: string | null;
  /** The folder made last: never left behind "Show all". */
  newFolderId: string | null;
  /** The folder to bring into view once (useDocumentFiling); emptied when its card is. */
  folderToShow: { current: string | null };
  onDropDocument: (docKey: string, folderId: string | null) => void;
  wide?: boolean;
}) {
  const [all, setAll] = useState(false);
  // A new folder shows itself: its button stays on the folded header, so it can be made from far down the page.
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const made = folderToShow.current && grid.current?.querySelector(`[data-folder="${folderToShow.current}"]`);
    if (!made) return;
    folderToShow.current = null;
    made.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [newFolderId, folderToShow]);
  const menu = useFolderMenu(verbs);
  const every = folderCards({ shown, folders, documents, myFiles });
  if (every.length === 0) return null;
  const { cards, total } = cappedFolderCards(every, all, newFolderId);
  return (
    <section>
      <DocumentsSectionLabel label="Folders" count={every.length} />
      <div ref={grid} className={cn("grid gap-[11px] pb-1 pr-1", wide ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-2")}>
        {cards.map((card) => {
          // "My files" is a view, not a folder: no menu, and nothing is dropped into it.
          const folder = card.id === MY_FILES_VIEW ? undefined : shown.find((f) => f.id === card.id);
          return (
            <Card
              key={card.id}
              card={card}
              motion={leavingKey === `folder:${card.id}` ? "leaving" : receivingId === card.id ? "receiving" : "idle"}
              onOpen={() => verbs.onOpen(card.id)}
              onContextMenu={folder && menu.onContextMenu(folder)}
              onMenuAt={folder && ((x, y) => menu.openAt(folder, x, y))}
              onDropDocument={folder ? onDropDocument : null}
            />
          );
        })}
      </div>
      {total > 0 && (
        <div className="mt-2 flex justify-center">
          <Button variant="outline" size="sm" onClick={() => setAll(true)} aria-label={`Show all ${total} folders`}>
            Show all {total}
          </Button>
        </div>
      )}
      {menu.menu}
    </section>
  );
}
