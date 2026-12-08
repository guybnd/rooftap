// A bar of actions that floats over the foot of a tab screen: Select mode's
// "3 selected" bar, the care starter list's "Add your own / Add 7 jobs".
// A tab screen ends at the top of the tab bar, and the tab bar already
// holds the phone's bottom inset, so the bar sits a fixed gap above the
// screen's foot. Adding the safe-area inset (or a guessed tab bar height)
// again lifts it into the middle of the list.
import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import { cn } from '../lib/cn';

/** Gap between the bar and the foot of the screen, in dp. */
export const FLOATING_BAR_GAP = 12;
/** Bottom padding a list needs so its last row scrolls clear of the bar. */
export const FLOATING_BAR_CLEARANCE = 96;

export interface FloatingBarProps extends ViewProps {
  children: React.ReactNode;
}

export function FloatingBar({ children, className, style, ...props }: FloatingBarProps) {
  return (
    <View
      className={cn(
        'absolute inset-x-4 flex-row items-center gap-2 rounded-2xl border border-border bg-popover px-3.5 py-2.5 shadow-lg',
        className
      )}
      style={[{ bottom: FLOATING_BAR_GAP }, style]}
      {...props}
    >
      {children}
    </View>
  );
}
