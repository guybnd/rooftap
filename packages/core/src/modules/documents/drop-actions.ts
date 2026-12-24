// What the places at the top do for the files in hand on the Documents page
// (HOUP-1136): Share, Remind me, Just me and Bin, in their order. The strip
// itself is core's carry/drop-strip.ts; what a drop does is use-drop-strip.ts.
import type { DropTile } from '../../carry/drop-strip';

export type DropAction = 'share' | 'remind' | 'justMe' | 'bin';

export const DROP_ACTIONS: Readonly<Record<DropAction, DropTile<DropAction>>> = {
  share: { id: 'share', label: 'Share', colour: 'cyan' },
  remind: { id: 'remind', label: 'Remind me', colour: 'lemon' },
  justMe: { id: 'justMe', label: 'Just me', colour: 'lavender' },
  bin: { id: 'bin', label: 'Bin', colour: 'pink', end: 'tile' },
};
