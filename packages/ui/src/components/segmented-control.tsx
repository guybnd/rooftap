// HOUP-68: native port of apps/web/src/components/ui/segmented-control.tsx
// (M2: segment sizing). `role="radiogroup"`/`role="radio"` become RN
// accessibility props; hover states are dropped (no pointer on touch).
import * as React from 'react';
import { Text, View } from 'react-native';
import { Check } from '../icons';
import { cn } from '../lib/cn';
import { select } from '../lib/haptics';
import { popSticker, usePopPage, useSketchControl } from '../theme/sketch';
import { SEGMENT_SIZES, SEGMENT_TONES, popDropShadow, type PopLook, type SegmentOption } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';
import { PopPressable } from '../primitives/pop-press';
import { cacheByLook } from '../lib/key-cache';
import { inkIcon } from '../lib/ink-icon';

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
const POP_PICKED = { paddingHorizontal: 12, zIndex: 2, elevation: 2 } as const;
const POP_FLAT_PRESSED = { transform: [{ translateY: 1 }] } as const;
const popFlat = cacheByLook((look) => {
  return {
    paddingHorizontal: 12,
    borderWidth: 2,
    borderRadius: 999,
    borderColor: look.line,
    backgroundColor: look.segment,
    boxShadow: 'none',
    zIndex: 1,
  } as const;
});
// Pick-one toggle (Guy's pick A): one joined sticker split by ink lines, the
// picked segment filled with the accent and pressed in. Rows of five or more
// options keep the loose stickers above.
const popBar = cacheByLook((look, tint) => {
  return {
    borderWidth: 2.5,
    borderColor: look.ink,
    borderRadius: 999,
    overflow: 'hidden',
    padding: 0,
    gap: 0,
    columnGap: 0,
    rowGap: 0,
    backgroundColor: tint,
    boxShadow: popDropShadow('m', look.ink),
  } as const;
});
// Each style factory keeps one object per input, so a segment's style stays
// the same object between draws (Pop batch 4).
const popBarSegment = (look: PopLook, first: boolean, picked: boolean, accent: string) =>
  popBarSegmentByKey(look, `${first ? 1 : 0}${picked ? 1 : 0}|${accent}`);
const popBarSegmentByKey = cacheByLook((look, k) => popBarSegmentOf(look, k[0] === '1', k[1] === '1', k.slice(3)));
function popBarSegmentOf(look: PopLook, first: boolean, picked: boolean, accent: string) {
  return {
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderLeftWidth: first ? 0 : 2.5,
    borderColor: look.ink,
    borderRadius: 0,
    margin: 0,
    paddingHorizontal: 10,
    // The pick sits pressed in: its label 2px lower, a dark band along its top.
    paddingTop: picked ? 11 : 9,
    paddingBottom: picked ? 7 : 9,
    backgroundColor: picked ? accent : 'transparent',
    boxShadow: 'none',
    overflow: 'hidden',
    transform: [],
  } as const;
}
/** The pressed-in band: a plain View, since Android draws inset shadows unevenly. */
const popBarText = cacheByLook((look) => ({ color: look.ink, fontWeight: '600' }) as const);
// Audit pick "selected" C (Dec 5): the pick keeps its colour and gains a
// tick and bold type, so it reads as on in both themes.
const POP_PICKED_WEIGHT = { fontWeight: '800' } as const;
// A loose segment not picked sits on the ground: the ground's own line colour, a little faded where that is ink.
const popIdleText = cacheByLook((look) => (look.dark ? ({ color: look.line, fontWeight: '600' } as const) : ({ color: look.line, fontWeight: '600', opacity: 0.8 } as const)));
const popPickedText = cacheByLook((look) => ({ color: look.ink, fontWeight: '700' }) as const);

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
  const { sketch: isSketch, pop } = useThemeMaterial();
  // Pop: loose stickers, the picked one filled with the page's accent.
  const page = usePopPage();
  const [pressing, setPressing] = React.useState<string | null>(null);
  const bar = pop && options.length <= 4;
  const { look } = page;
  return (
    <View
      style={bar ? popBar(look, page.tints.buttonFill) : pop ? POP_ROW : sketch}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      className={cn(
        'flex-row gap-1 rounded-lg border border-border bg-muted/40 p-1',
        wrap && 'flex-wrap',
        fitContent && 'self-start',
        className
      )}
    >
      {options.map((opt, i) => {
        const active = opt.value === value;
        return (
          // A Pop sticker sinks on press (Hearth 8.2, PopPressable); a flat
          // segment has no drop to sink onto and keeps its small dip.
          <PopPressable
            key={opt.value}
            // A flat segment dips at the touch, as it did before it shared the press.
            immediate={!active}
            accessibilityRole="radio"
            accessibilityLabel={opt.ariaLabel ?? opt.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) select();
              onChange(opt.value);
            }}
            onPressIn={pop && !bar ? () => setPressing(opt.value) : undefined}
            onPressOut={pop && !bar ? () => setPressing(null) : undefined}
            className={cn(
              'flex-row items-center justify-center gap-1.5 rounded-md',
              wrap || fitContent ? 'flex-none' : 'flex-1',
              SEGMENT_SIZES[size].box,
              // Every segment carries a 1px border (transparent when idle) so
              // picking one never changes widths: Android kept the old width
              // and wrapped "To buy" to "To" when the border moved away.
              'border',
              active
                ? [SEGMENT_TONES[tone].box, tone === 'accent' ? 'border-primary/40' : 'border-border']
                : // shadow-none sets the same CSS variable as shadow-sm, so a
                  // segment's first pick doesn't make NativeWind remount it
                  // (HOUP-678).
                  'border-transparent shadow-none'
            )}
            style={
              bar
                ? popBarSegment(look, i === 0, active, page.accent)
                : pop
                ? active
                  ? // The picked one is the only full sticker (accent fill, rim,
                    // hard drop) and paints above its neighbours, so a later
                    // sibling's rim never covers it.
                    [popSticker(page.accent, look), POP_PICKED]
                  : // The rest lie flat: outline only, no rim or drop.
                    [popFlat(look), pressing === opt.value && POP_FLAT_PRESSED]
                : isSketch && active
                  ? SKETCH_PICKED
                  : undefined
            }
          >
            {/* Pop: the picked segment shows a tick in place of its own icon
                (an icon-only bar keeps its icon, the only thing it shows). */}
            {pop && active && !iconOnly ? (
              <Check size={size === 'sm' ? 12 : 14} strokeWidth={3.5} color={look.ink} />
            ) : bar || (pop && active) ? (
              // A bright fill: the icon is lettered as the words beside it (HOUP-1187).
              inkIcon(opt.icon, look)
            ) : (
              opt.icon
            )}
            {!iconOnly && (
              <Text
                numberOfLines={1}
                className={cn(
                  'font-medium',
                  SEGMENT_SIZES[size].text,
                  active ? SEGMENT_TONES[tone].text : 'text-muted-foreground'
                )}
                style={bar ? [popBarText(look), active && POP_PICKED_WEIGHT] : pop ? (active ? popPickedText(look) : popIdleText(look)) : isSketch && active ? SKETCH_PICKED_TEXT : undefined}
              >
                {opt.label}
              </Text>
            )}
          </PopPressable>
        );
      })}
    </View>
  );
}

export type { SegmentOption } from '@homeup/core';
