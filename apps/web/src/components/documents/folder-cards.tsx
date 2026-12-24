"use client";

// The folder cards at the top of Documents (HOUP-1128, Guy's pick C of Dec 23
// 2026): two across on a phone's browser, three in the wide explorer, eight
// before "Show all". A click opens a folder and a hold looks inside it
// (HOUP-1135); a right-click or the button a mouse brings up gives its menu, as
// an open folder's own button does. Files dropped on a card go in it, and a
// card can be dragged into another (folder-drag.tsx).
// Which cards and what they say is core folderCards. Phone twin:
// FolderCardPair in the app's folder-ui.tsx.
import { useEffect, useRef, useState } from "react";
import { cappedCards, folderCards, folderKey, folderRowMenu, MY_FILES_VIEW, type DocumentFolder, type FolderCardFacts, type FolderCardsInput, useToday } from "@homeup/core";
import { Button } from "@/components/ui/button";
import { FolderCard } from "@/components/ui/folder-card";
import { dragItem, dropPlace, peekFolder, useCarriedClass } from "@/components/ui/folder-drag";
import { MoreHorizontal } from "@/components/ui/icons";
import { useFolderPaint } from "@/components/ui/folder-picture";
import { useRowContextMenu } from "@/components/ui/row-context-menu";
import { cn } from "@/lib/utils";
import { DocumentsSectionLabel, rowMotionClass } from "./folder-browser";
import { ShowAll } from "./show-all";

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
}: {
  card: FolderCardFacts;
  motion: "idle" | "leaving" | "receiving";
  onOpen: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onMenuAt?: (x: number, y: number) => void;
}) {
  const { label, ...face } = card;
  // "My files" is a view, not a folder: no menu, and nothing is dropped into it.
  const isFolder = !!onMenuAt;
  const carried = useCarriedClass(folderKey(card.id));
  const { ink, text, fill } = useFolderPaint(face.colour);
  return (
    <div
      data-folder={card.id}
      onContextMenu={onContextMenu}
      {...peekFolder(card.id)}
      {...(isFolder && { ...dragItem(folderKey(card.id)), ...dropPlace("p", card.id) })}
      className={cn("group relative min-w-0 select-none [-webkit-touch-callout:none]", rowMotionClass(motion), motion === "receiving" && "bg-transparent", carried)}
    >
      <FolderCard
        {...face}
        aria-label={label ?? `${face.name}, folder, ${face.line}`}
        onClick={onOpen}
      />
      {onMenuAt && (
        <button
          type="button"
          aria-label={`${face.name} actions`}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            onMenuAt(box.right, box.bottom);
          }}
          // It comes with a mouse over the card or the keyboard on it. It covers the end of the name while it shows, so the name keeps the room.
          className="absolute right-1 top-1/2 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 pointer-fine:flex"
          style={{ color: text ?? ink, backgroundColor: fill }}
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
  wide = false,
  ...verbs
}: Required<FolderVerbs> & {
  /** The folders of the open level. */
  shown: DocumentFolder[];
  folders: DocumentFolder[];
  documents: FolderCardsInput["documents"];
  /** Your own Just me files when "My files" leads the cards, else 0 (HOUP-851). */
  myFiles: number;
  leavingKey: string | null;
  receivingId: string | null;
  /** The folder made last: never left behind "Show all". */
  newFolderId: string | null;
  /** The folder to bring into view once (useDocumentFiling); emptied when its card is. */
  folderToShow: { current: string | null };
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
  const every = folderCards({ shown, folders, documents, myFiles, today: useToday() });
  if (every.length === 0) return null;
  const { cards, total } = cappedCards(every, all, { keep: (card) => card.id === newFolderId });
  return (
    <section>
      <DocumentsSectionLabel label="Folders" count={every.length} />
      <div ref={grid} className={cn("grid gap-[11px] pb-1 pr-1", wide ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-2")}>
        {cards.map((card) => {
          const folder = card.id === MY_FILES_VIEW ? undefined : shown.find((f) => f.id === card.id);
          return (
            <Card
              key={card.id}
              card={card}
              motion={leavingKey === folderKey(card.id) ? "leaving" : receivingId === card.id ? "receiving" : "idle"}
              onOpen={() => verbs.onOpen(card.id)}
              onContextMenu={folder && menu.onContextMenu(folder)}
              onMenuAt={folder && ((x, y) => menu.openAt(folder, x, y))}
            />
          );
        })}
      </div>
      <ShowAll total={total} what="folders" onClick={() => setAll(true)} />
      {menu.menu}
    </section>
  );
}
