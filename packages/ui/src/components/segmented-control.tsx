// HOUP-68: native port of apps/web/src/components/ui/segmented-control.tsx
// (M2: segment sizing). `role="radiogroup"`/`role="radio"` become RN
// accessibility props; hover states are dropped (no pointer on touch).
import * as React from 'react';
import { Pressable, Text, View } from 'react-native';
import { cn } from '../lib/cn';
import { select } from '../lib/haptics';
import { popSticker, usePopPage, useSketchControl } from '../theme/sketch';
import { useThemeMaterial } from '../theme/theme-provider';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Let segments wrap to a second line (for many options, e.g. cadence). */
  wrap?: boolean;
  /** HOUP-173: size the control (and its segments) to their content instead
   * of stretching to fill the row — for placing several compact controls
   * side by side (e.g. tasks' All/Mine + Date/Person filters sharing one
   * line). Unlike `wrap`, the container itself never wraps to a second
   * line — reserve this for controls with few, short-label options that
   * always fit on one line. */
  fitContent?: boolean;
  size?: 'sm' | 'md';
  /** HOUP-172: render each segment's `icon` only, dropping the text label — for
   * tight spots (e.g. a type filter beside a count line) where a labeled
   * control would overflow its container's `overflow-hidden` edge. The full
   * label still reaches assistive tech via each segment's own accessibility
   * label. Requires every option to pass `icon`. */
  iconOnly?: boolean;
  /** `accent` tints the chosen segment coral (Hearth: --primary marks what
   * is interactive and on), for a filter that should read at a glance. */
  tone?: 'neutral' | 'accent';
  accessibilityLabel?: string;
  className?: string;
}

const SKETCH_PICKED = { backgroundColor: '#FFD24A', borderColor: 'transparent', boxShadow: 'none', borderRadius: 14 } as const;
const SKETCH_PICKED_TEXT = { color: '#2B2233' } as const;
const POP_ROW = { borderWidth: 0, backgroundColor: 'transparent', gap: 9, padding: 4, overflow: 'visible' } as const;
const POP_SEGMENT_TEXT = { color: '#161616', fontWeight: '700' } as const;

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  wrap = false,
  fitContent = false,
  size = 'md',
  iconOnly = false,
  tone = 'neutral',
  accessibilityLabel,
  className,
}: SegmentedControlProps<T>) {
  // Marker sketch: one outlined box, the picked segment a yellow pill.
  const sketch = useSketchControl();
  const { sketch: isSketch, pop, still } = useThemeMaterial();
  // Pop: loose stickers, the picked one filled with the page's accent.
  const page = usePopPage();
  const [pressing, setPressing] = React.useState<string | null>(null);
  return (
    <View
      style={pop ? POP_ROW : sketch}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      className={cn(
        'flex-row gap-1 rounded-lg border border-border bg-muted/40 p-1',
        wrap && 'flex-wrap',
        fitContent && 'self-start',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) select();
              onChange(opt.value);
            }}
            onPressIn={pop ? () => setPressing(opt.value) : undefined}
            onPressOut={pop ? () => setPressing(null) : undefined}
            className={cn(
              'flex-row items-center justify-center gap-1.5 rounded-md',
              wrap || fitContent ? 'flex-none' : 'flex-1',
              size === 'sm' ? 'px-2 py-1' : 'px-3 py-1.5',
              // Every segment carries a 1px border (transparent when idle) so
              // picking one never changes widths: Android kept the old width
              // and wrapped "To buy" to "To" when the border moved away.
              'border',
              active
                ? tone === 'accent'
                  ? 'border-primary/40 bg-primary/15'
                  : 'bg-background shadow-sm border-border'
                : // shadow-none sets the same CSS variable as shadow-sm, so a
                  // segment's first pick doesn't make NativeWind remount it
                  // (HOUP-678).
                  'border-transparent shadow-none'
            )}
            style={
              pop
                ? [popSticker(active ? page.accent : page.tints.buttonFill, pressing === opt.value, still), { paddingHorizontal: 12 }]
                : isSketch && active
                  ? SKETCH_PICKED
                  : undefined
            }
          >
            {opt.icon}
            {!iconOnly && (
              <Text
                numberOfLines={1}
                className={cn(
                  'font-medium',
                  size === 'sm' ? 'text-xs' : 'text-sm',
                  active ? (tone === 'accent' ? 'text-primary' : 'text-foreground') : 'text-muted-foreground'
                )}
                style={pop ? POP_SEGMENT_TEXT : isSketch && active ? SKETCH_PICKED_TEXT : undefined}
              >
                {opt.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
