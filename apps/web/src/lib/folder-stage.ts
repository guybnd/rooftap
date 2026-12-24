"use client";

// What the parts of a file's way into a folder share on the web (HOUP-1131):
// core's folder stage in plain boxes, which the frame loop in
// components/ui/folder-drag.tsx writes, core's small store for what React has
// to know, and the elements a frame draws. Phone twin: packages/ui
// src/lib/folder-stage.ts.
import { createFolderDragStore, makeFolderStage, type DragBox, type CarriedFolderFace, type FileFace, type FolderStage } from "@homeup/core";

/** A file or a folder as its card and its sheet of paper show it. */
export type CarriedItem = {
  /** Its row or card in the window, or null while it is off the screen. */
  box: DragBox | null;
} & (FileFace | CarriedFolderFace);

/** Where an element is in the window. */
export const boxOf = (el: Element): DragBox => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/** `open`: the mouse is over it. `taking`: files are on their way in. `waits`: the same folder, drawn elsewhere on the page, so its count waits too. `near`: it was one of these a moment ago. */
export type FolderPlaceState = "near" | "open" | "taking" | "waits";

/** Rows by the list's key, folders by place: `p:<id>` a card on the page, `t:<id>` a row of the side list. */
export const folderStore = createFolderDragStore<CarriedItem, FolderPlaceState>();

export const folderStage: FolderStage = makeFolderStage((value) => ({ value }));

/** What a frame draws. Each part puts its elements here while it is on the screen. */
export const drawn = {
  cards: new Map<number, { place: HTMLElement; card: HTMLElement; sheet: HTMLElement }>(),
  /** The folder pictures that can open, by place, each with the paper that drops in. */
  pictures: new Map<string, HTMLElement>(),
  dust: new Map<number, HTMLElement>(),
};
