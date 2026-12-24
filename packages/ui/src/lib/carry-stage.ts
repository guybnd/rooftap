// What the parts that carry a thing into a target share on the phone
// (HOUP-1129, HOUP-1130, HOUP-1196): the page's rows and targets, the layer that
// draws the carried cards and the dock over the whole app, and the tab bar that
// makes room. Core's carry stage, with each number in a shared value the UI
// thread writes, and core's small store for what React has to know.
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import { createCarryStore, makeCarryStage, type CarryStage as CoreStage, type DragBox, type DropTile, type PeekFan } from '@homeup/core';
import type { LeadingTileIcon } from '../components/leading-tile';

/** A place at the top, with the app's icon for it. */
export type CarryTile = DropTile & { Icon: LeadingTileIcon };

export type CarryStage = { [K in keyof CoreStage]: SharedValue<CoreStage[K]['value']> };
let made: CarryStage | null = null;
/** The one stage, made the first time something needs it. */
export function carryStage(): CarryStage {
  return (made ??= makeCarryStage(makeMutable) as CarryStage);
}

export interface PeekStage {
  /** What a finger can be on while a target is held open: the cards of its fan and the target itself. Null while none is open. */
  open: SharedValue<{ to: PeekFan['to']; card: DragBox } | null>;
  /** The card of the fan under the finger. */
  under: SharedValue<number | null>;
}
let peek: PeekStage | null = null;
export function peekStage(): PeekStage {
  return (peek ??= { open: makeMutable<PeekStage['open']['value']>(null), under: makeMutable<number | null>(null) });
}

export const carryStore = createCarryStore<CarryTile>();
