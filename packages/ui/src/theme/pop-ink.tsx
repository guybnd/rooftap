// Text on a bright fill (a yellow, mint, pink or cyan card, a main button)
// must be dark ink, not a dark look's white. NativeWind's vars() overrides
// proved unreliable for this on the phone (a spread loses them), so a block
// says so through this context and Text paints its own colour.
import * as React from 'react';
import type { PopLook } from '@homeup/core';
import { cacheByLook } from '../lib/key-cache';

type BlockInk = { ink: { color: string }; soft: { color: string } };

export const popBlockInk = cacheByLook((look): BlockInk => ({ ink: { color: look.ink }, soft: { color: look.inkSoft } }));

/** The ink inside a bright block, or null off one. */
export const PopOnBlockContext = React.createContext<BlockInk | null>(null);

/** Letters everything inside in this look's ink; null for no bright fill here. */
export function PopOnBlock({ look, children }: { look: PopLook | null; children?: React.ReactNode }) {
  return <PopOnBlockContext.Provider value={look ? popBlockInk(look) : null}>{children}</PopOnBlockContext.Provider>;
}

/**
 * A piece with a fill of its own (a chip, a comment line) that can stand on a bright block. Its words sit on that
 * fill, not on the block, so they keep the look's own colours (HOUP-1155: "Checklist 0/5" was ink on a dark pill).
 */
export function PopOffBlock({ children }: { children?: React.ReactNode }) {
  return <PopOnBlock look={null}>{children}</PopOnBlock>;
}

/** The ink colour for a Text's classes on a bright block, or null off one. */
export function usePopBlockInk(className: string | undefined): { color: string } | null {
  const block = React.useContext(PopOnBlockContext);
  if (!block) return null;
  return className && /(^|\s)text-muted-foreground/.test(className) ? block.soft : block.ink;
}

/**
 * An icon's colour on a bright block: ink (soft ink for a muted icon), or
 * null off one. Icons are not Text, so they read the block here.
 */
export function usePopBlockIconInk(muted = true): string | null {
  const block = React.useContext(PopOnBlockContext);
  if (!block) return null;
  return muted ? block.soft.color : block.ink.color;
}
