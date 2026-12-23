// HOUP-91: native port of apps/web/src/components/ui/pulse-tile.tsx. Hearth
// §11 pulse-tile + H3 (local 3px meter, omitted for a delta/bare-count tile).
// HOUP-204: added the optional `Icon` slot — apps/web's local (non-shared)
// PulseTile in apps/home/hero-modules.tsx has always had one (e.g. Groceries'
// ShoppingCart); this shared component didn't, so every native pulse tile was
// icon-less regardless of caller intent.
// HOUP-222: added the optional `onPress` — web's local PulseTile is always
// its own button with a pressed-state affordance (usePressable's scale +
// `data-[pressed]:bg-muted/60`); this shared component had no press styling
// of its own, so navigable callers (home's hero grid) wrapped it in a bare
// `<Pressable>` with zero visual feedback on touch-down. `onPress` opts a
// tile into that same scale+bg affordance; display-only tiles (appointments/
// costs/groceries/setup KPI strips) omit it and stay a plain View.
import { type ComponentType, type ReactNode } from 'react';
import { View, type PressableProps, type ViewProps, type ViewStyle } from 'react-native';
import { POP_HOME_CHIP, popCalm, type HomeChipKey } from '@homeup/core';
import { Text } from './text';
import { cn } from '../lib/cn';
import { ProgressBar } from './progress-bar';
import { PopPressable } from '../primitives/pop-press';
import { usePopPage, usePopSmallCard } from '../theme/sketch';
import { MeterTrack } from './meter-track';
import { PopOnBlock, usePopBlockIconInk } from '../theme/pop-ink';
import { useThemeMaterial } from '../theme/theme-provider';

export type PulseTileIcon = ComponentType<{ size?: number; className?: string }>;

export type PulseTileTone = 'neutral' | 'success' | 'warning' | 'danger';

const TONE_VALUE_CLASS: Record<PulseTileTone, string> = {
  neutral: 'text-foreground',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
};

const TONE_FILL_CLASS: Record<PulseTileTone, string> = {
  neutral: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
};

export interface PulseTileProps extends ViewProps {
  /** Micro-label (T4: 10.5px uppercase +0.1em). */
  label: string;
  /** Optional leading glyph next to the label, matching web's local PulseTile Icon slot. */
  Icon?: PulseTileIcon;
  /** Tabular, value-first; unit/qualifier text should be wrapped in a muted child by the caller. */
  value: ReactNode;
  /** Omit for a meter-less tile (a delta or bare count, not a fraction of a whole). */
  meter?: { value: number; total: number };
  tone?: PulseTileTone;
  /** Makes the tile its own tap target with the Hearth pressed-state affordance (scale + bg tint). Omit for a display-only tile. */
  onPress?: PressableProps['onPress'];
  /** Hearth v2: a shortcut whose lens is open on Home wears a coral ring (interactive state, H2). */
  selected?: boolean;
  /** Pop: the section whose tile colour this card wears (defaults to the screen's). */
  section?: string;
  /** A second line under the value (Pop Home chips: "of $9,000 goal"), up to two lines. */
  sub?: string;
  /** Pop Home chips: kept whole after a value that truncates ("today" after a long bill name). */
  valueEnd?: string;
  /**
   * Pop Home's chip under the Now card (round 4 tiles A2, HOUP-885): its own colour and deep-shade drop, the
   * value and `sub` on two lines, a 10 px bar for the meter, and pressed in with a ring while its list shows.
   */
  chip?: HomeChipKey;
}

export function PulseTile(allProps: PulseTileProps) {
  const material = useThemeMaterial();
  if (material.pop && allProps.chip) return <PopHomeChip {...allProps} chip={allProps.chip} />;
  return <PlainPulseTile {...allProps} />;
}

function PlainPulseTile({ label, Icon, value, meter, tone = 'neutral', className, onPress, selected, section, style, sub: _sub, chip: _chip, valueEnd: _valueEnd, ...props }: PulseTileProps) {
  const pop = usePopSmallCard(section, !!selected, !!onPress);
  const material = useThemeMaterial();
  // Vapor: the tile is a bright block, so its text is ink. The shared Text
  // reads the block (an RN Text kept the night's white: HOUP-724).
  const content = (
    <PopOnBlock look={material.pop && material.look.dark ? material.look : null}>
      <View className="flex-row items-center gap-1">
        {Icon && <PulseTileGlyph Icon={Icon} />}
        <Text numberOfLines={1} className="text-micro-label uppercase text-muted-foreground">
          {label}
        </Text>
      </View>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text className={cn('text-sm font-semibold tabular-nums', TONE_VALUE_CLASS[tone])}>{value}</Text>
      ) : (
        value
      )}
      {meter && (
        <ProgressBar
          value={meter.value}
          total={meter.total}
          fillClassName={TONE_FILL_CLASS[tone]}
          status={tone === 'success' ? 'fine' : undefined}
          className="h-[3px]"
        />
      )}
    </PopOnBlock>
  );

  if (onPress) {
    return (
      // Pop (Hearth 8.2): the tile is a sticker that sinks onto its drop; the other themes dip it a little.
      <PopPressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={selected !== undefined ? { selected } : undefined}
        className={cn(
          'min-h-11 flex-col gap-1 rounded-lg bg-muted/40 px-3 py-2.5 active:bg-muted/60',
          !material.pop && 'active:scale-[0.97]',
          className,
          // The ring is drawn as a border on every lens tile so turning it on doesn't nudge the layout.
          selected !== undefined && 'border-[1.5px]',
          selected ? 'border-primary' : selected === false && 'border-transparent',
        )}
        style={[style, pop]}
        {...props}
      >
        {content}
      </PopPressable>
    );
  }

  return (
    <View className={cn('min-h-11 flex-col gap-1 rounded-lg bg-muted/40 px-3 py-2.5', className)} style={[style, pop]} {...props}>
      {content}
    </View>
  );
}

/** Pop Home's chip (tiles A2): values from core POP_HOME_CHIP, the mock's `.t` / `.gx .chip.sel`. Web twin: components/ui/pulse-tile.tsx. */
function PopHomeChip({ label, Icon, value, valueEnd, sub, meter, onPress, selected, chip, style, className, accessibilityLabel, tone, section: _section, ...props }: PulseTileProps & { chip: HomeChipKey }) {
  const page = usePopPage();
  const C = POP_HOME_CHIP;
  const colour = C.colour[chip];
  const ink = page.look.ink;
  const danger = tone === 'danger';
  // The chip's text is its name: what it says on both lines, so a screen reader hears the second line too.
  const words = accessibilityLabel ?? [label, typeof value === 'string' ? `${value}${valueEnd ? ` ${valueEnd}` : ''}` : null, sub].filter(Boolean).join(', ');
  const box: ViewStyle = {
    // Grow to the row's height from its own content height. `flex: 1` (also a caller's `flex-1` class) sets
    // basis 0, so after a re-layout Yoga sized the chip to minHeight alone and clipped its second line.
    // The explicit basis and shrink here win over the class.
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 'auto',
    minWidth: 0,
    minHeight: C.minHeight,
    paddingHorizontal: C.pad.x,
    paddingVertical: C.pad.y,
    gap: C.inner,
    borderWidth: C.line,
    borderColor: ink,
    borderRadius: C.radius,
    // The mock drew day only: at night the chip calms like the other small cards.
    backgroundColor: page.look.dark ? popCalm(colour.fill) : colour.fill,
    // Picked: pressed onto its drop, with a ring around it.
    boxShadow: selected ? 'none' : `${C.drop.x}px ${C.drop.y}px 0px ${colour.shade}`,
    transform: selected ? [{ translateX: C.selected.dx }, { translateY: C.selected.dy }] : [],
    outlineWidth: selected ? C.selected.ring : 0,
    outlineOffset: C.selected.ringGap,
    outlineColor: ink,
    outlineStyle: 'solid',
  };
  const Glyph = Icon as ComponentType<{ size?: number; color?: string; strokeWidth?: number }> | undefined;
  const valueFace = { fontSize: C.value.px, fontWeight: C.value.weight, lineHeight: C.value.px * C.value.lineHeight, fontVariant: ['tabular-nums' as const] };
  const body = (
    <>
      <View className="flex-row items-center" style={{ gap: C.head.gap }}>
        {Glyph && <Glyph size={C.head.iconPx} color={ink} strokeWidth={C.head.iconStroke} />}
        <Text numberOfLines={1} style={{ fontSize: C.head.px, fontWeight: C.head.weight, letterSpacing: C.head.px * C.head.track, color: ink }}>
          {label.toUpperCase()}
        </Text>
      </View>
      {typeof value === 'string' || typeof value === 'number' ? (
        <View className="flex-row" style={{ columnGap: C.value.px * 0.25 }}>
          <Text numberOfLines={1} className="shrink" style={[valueFace, { color: danger ? C.danger.ink : ink }]}>
            {value}
          </Text>
          {!!valueEnd && <Text numberOfLines={1} className="shrink-0" style={[valueFace, { color: ink }]}>{valueEnd}</Text>}
        </View>
      ) : (
        value
      )}
      {!!sub && (
        <Text numberOfLines={C.sub.lines} style={{ fontSize: C.sub.px, fontWeight: C.sub.weight, lineHeight: C.sub.px * C.sub.lineHeight, opacity: C.sub.opacity, color: ink }}>
          {sub}
        </Text>
      )}
      {meter && (
        <MeterTrack heightPx={C.bar.height} style={{ marginTop: 'auto' }}>
          <View style={{ width: `${Math.min(100, meter.total > 0 ? (meter.value / meter.total) * 100 : 0)}%`, height: '100%', backgroundColor: danger ? C.danger.fill : C.bar.fill }} />
        </MeterTrack>
      )}
    </>
  );
  if (!onPress) {
    return (
      <View className={className} style={[box, style as ViewStyle]} accessible accessibilityLabel={words} {...props}>
        {body}
      </View>
    );
  }
  return (
    <PopPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={words}
      accessibilityState={selected !== undefined ? { selected } : undefined}
      className={className}
      style={[box, style as ViewStyle]}
      {...props}
    >
      {body}
    </PopPressable>
  );
}

/** The label's glyph: muted, or soft ink on a Vapor block. */
function PulseTileGlyph({ Icon }: { Icon: PulseTileIcon }) {
  const ink = usePopBlockIconInk();
  const Glyph = Icon as ComponentType<{ size?: number; className?: string; color?: string }>;
  return ink ? <Glyph size={12} color={ink} className="shrink-0" /> : <Glyph size={12} className="shrink-0 text-muted-foreground" />;
}
