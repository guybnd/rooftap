// The arrow of a row that opens in place. It swaps the glyph and never turns it:
// react-native-svg applies a transform on an icon twice, once on the view and
// once inside it around the corner, so a turned icon draws out of its own box
// and is gone. Guard: packages/ui/src/icons/no-turned-icon.test.ts.
import * as React from 'react';
import { ChevronDown, ChevronRight, ChevronUp } from '../icons';

export interface FoldChevronProps {
  open: boolean;
  /** Where the arrow points while closed: down, then up when open (default), or right, then down. */
  from?: 'down' | 'right';
  size?: number;
  className?: string;
  /** Wins over the class, as on any icon: a lit Pop button letters its icons in ink through it. */
  color?: string;
}

export function FoldChevron({ open, from = 'down', size = 16, className = 'text-muted-foreground', color }: FoldChevronProps) {
  const Arrow = from === 'right' ? (open ? ChevronDown : ChevronRight) : open ? ChevronUp : ChevronDown;
  return <Arrow size={size} className={className} color={color} />;
}
