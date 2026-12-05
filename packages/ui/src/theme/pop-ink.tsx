// Vapor (Pop night): text that sits on a bright block (a yellow, mint, pink
// or cyan card) must be dark ink, not the night's white. NativeWind's vars()
// overrides proved unreliable for this on the phone (a spread loses them), so
// a block says so through this context and Text paints its own colour.
import * as React from 'react';
import { VAPOR } from '@homeup/core';

/** True inside a bright Vapor block. */
export const PopOnBlockContext = React.createContext(false);

export function PopOnBlock({ on, children }: { on: boolean; children?: React.ReactNode }) {
  return <PopOnBlockContext.Provider value={on}>{children}</PopOnBlockContext.Provider>;
}

const INK = { color: VAPOR.ink } as const;
const INK_SOFT = { color: '#3B2466' } as const;

/** The ink colour for a Text's classes on a bright block, or null off one. */
export function usePopBlockInk(className: string | undefined): typeof INK | typeof INK_SOFT | null {
  const on = React.useContext(PopOnBlockContext);
  if (!on) return null;
  return className && /(^|\s)text-muted-foreground/.test(className) ? INK_SOFT : INK;
}
