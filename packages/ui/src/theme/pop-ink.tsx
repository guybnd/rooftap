// Vapor (Pop night): text that sits on a bright block (a yellow, mint, pink
// or cyan card) must be dark ink, not the night's white. NativeWind's vars()
// overrides proved unreliable for this on the phone (a spread loses them), so
// a block says so through this context and Text paints its own colour.
import * as React from 'react';
import { VAPOR } from '@homeup/core';

type BlockInk = { ink: { color: string }; soft: { color: string } };

const VAPOR_INK: BlockInk = { ink: { color: VAPOR.ink }, soft: { color: VAPOR.inkSoft } };
/** Pop day's ink: a lime or yellow main button is lettered in it, never white. */
export const POP_DAY_INK = '#161616';
const DAY_INK: BlockInk = { ink: { color: POP_DAY_INK }, soft: { color: '#3D3D3D' } };

/** The ink inside a bright block, or null off one. */
export const PopOnBlockContext = React.createContext<BlockInk | null>(null);

/** `ink`: 'day' letters a bright Pop day surface (the main button) in black ink; the default is Vapor's night ink. */
export function PopOnBlock({ on, ink, children }: { on: boolean; ink?: 'day' | 'night'; children?: React.ReactNode }) {
  return <PopOnBlockContext.Provider value={on ? (ink === 'day' ? DAY_INK : VAPOR_INK) : null}>{children}</PopOnBlockContext.Provider>;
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
