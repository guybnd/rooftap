// HOUP-988: the one place every web icon is drawn through. Screens import
// icons from "@/components/ui/icons" (never from lucide or phosphor), so a
// change to how icons draw is made here once. Same rule as the phone's
// packages/ui/src/icons/define-icon.ts.
import { memo, type ComponentType } from "react";
import { iconPropsEqual } from "@homeup/core";

/**
 * Wraps a vendor glyph as an app icon that skips a redraw when its props did
 * not change (core `iconPropsEqual`). Keeps the glyph's prop types; refs
 * pass through.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function defineIcon<C extends ComponentType<any>>(Glyph: C): C {
  return memo(Glyph, iconPropsEqual) as unknown as C;
}
