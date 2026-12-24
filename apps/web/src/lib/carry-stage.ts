"use client";

// What the parts that carry a thing into a target share on the web (HOUP-1131,
// HOUP-1196): core's carry stage in plain boxes, which the frame loop in
// components/ui/carry.tsx writes, core's small store for what React has to
// know, and the elements a frame draws. Phone twin: packages/ui
// src/lib/carry-stage.ts.
import { createCarryStore, makeCarryStage, type CarryStage, type DragBox, type DropTile } from "@homeup/core";
import type { IconComponent } from "@/components/ui/icons";

/** A place at the top, with the app's icon for it. */
export type CarryTile = DropTile & { Icon: IconComponent };

/** Where an element is in the window. */
export const boxOf = (el: Element): DragBox => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/** `open`: the mouse is over it. `taking`: things are on their way in. `waits`: the same target, drawn elsewhere on the page, so its count waits too. `near`: it was one of these a moment ago. */
export type TargetPlaceState = "near" | "open" | "taking" | "waits";

/** Rows by the list's key, targets by place: `p:<id>` a card on the page, `t:<id>` a row of the side list. */
export const carryStore = createCarryStore<CarryTile, TargetPlaceState>();

export const carryStage: CarryStage = makeCarryStage((value) => ({ value }));

/** What a frame draws. Each part puts its elements here while it is on the screen. */
export const drawn = {
  cards: new Map<number, { place: HTMLElement; card: HTMLElement; sheet: HTMLElement }>(),
  /** The target pictures that can open, by place, each with the paper that drops in. */
  pictures: new Map<string, HTMLElement>(),
  dust: new Map<number, HTMLElement>(),
};
