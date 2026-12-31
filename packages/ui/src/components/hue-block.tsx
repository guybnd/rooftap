// A bright block in one hue, and the two things drawn on it: a number tile
// (HueStat) and a week in seven squares (WeekSquares). Under Pop it is a
// sticker in the hue with its deep shade as the drop, lettered in ink. In the
// other themes it wears the hue's own tile colours. Numbers are core
// hue-block.ts. Web twin: apps/web/src/components/ui/hue-block.tsx.
import * as React from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { HUE_BLOCK, HUE_STAT, WEEK_BARS, WEEK_SQUARES, hueSwatch, popTile, weekBarPx, type HueBlockSize, type HueStatProps, type SectionHue, type WeekBarsProps, type WeekSquare } from '@homeup/core';
import { cn } from '../lib/cn';
import { boxLine } from '../lib/ink-line';
import { stickerStyle } from '../lib/sticker-style';
import { useSketchHeading } from '../theme/sketch';
import { PopOnBlock } from '../theme/pop-ink';
import { useThemeMaterial } from '../theme/theme-provider';
import { ArriveView } from './arrive';
import { Card } from './card';
import { Text } from './text';

type BlockIcon = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

const cornersStyle = ([a, b, c, d]: readonly [number, number, number, number]): ViewStyle => ({
  borderTopLeftRadius: a,
  borderTopRightRadius: b,
  borderBottomRightRadius: c,
  borderBottomLeftRadius: d,
});

/** The block's two colours: its face, and what is drawn on it. */
function useBlockColours(hue: SectionHue): { face: string; on: string } {
  const { pop, look, scheme } = useThemeMaterial();
  if (pop) return { face: popTile(hue, look).cardFill, on: look.ink };
  const swatch = hueSwatch(hue, scheme);
  return { face: swatch.tile, on: swatch.glyph };
}

export function HueBlock({ hue, size = 'card', className, style, children }: { hue: SectionHue; size?: HueBlockSize; className?: string; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const { pop, look } = useThemeMaterial();
  const { face } = useBlockColours(hue);
  const S = HUE_BLOCK[size];
  const box = React.useMemo<ViewStyle>(() => {
    const corners = cornersStyle(S.corners);
    return pop ? stickerStyle({ fill: face, line: HUE_BLOCK.line, drop: S.drop, dropColor: popTile(hue, look).cardShadow, shape: corners }, look) : { ...corners, backgroundColor: face };
  }, [pop, look, face, hue, S]);
  return (
    <ArriveView className={className} style={[box, { paddingHorizontal: S.padX, paddingVertical: S.padY }, style]}>
      <PopOnBlock look={pop ? look : null}>{children}</PopOnBlock>
    </ArriveView>
  );
}

const GROW: ViewStyle = { flexGrow: 1 };

/** A number on a tile of its own colour: "Steps, 8,420, a day, on average". With `onPress` it is a button. */
export function HueStat({ hue, Icon, label, value, caption, onPress, open, className }: HueStatProps<BlockIcon> & { className?: string }) {
  const { on } = useBlockColours(hue);
  const lettering = useSketchHeading();
  const name = `${label}, ${value} ${caption}`;
  const tile = (
    // Inside its button the block takes the content's height and grows to the
    // button's: flex-1 there starts from no height, and the tile falls in.
    <HueBlock hue={hue} size="tile" className={onPress ? undefined : cn('min-w-0 flex-1', className)} style={onPress ? GROW : undefined}>
      <View accessible={!onPress} accessibilityLabel={onPress ? undefined : name}>
        <View className="flex-row items-center" style={{ gap: HUE_STAT.iconGap }}>
          <Icon size={HUE_STAT.iconPx} color={on} strokeWidth={2.1} />
          <Text numberOfLines={1} className="font-semibold text-foreground" style={{ fontSize: HUE_STAT.labelPx }}>
            {label}
          </Text>
        </View>
        <Text numberOfLines={1} className="font-heading font-semibold text-foreground" style={[{ fontSize: HUE_STAT.valuePx, lineHeight: HUE_STAT.valuePx * 1.2, marginTop: HUE_STAT.valueTop, fontVariant: ['tabular-nums'] }, lettering]}>
          {value}
        </Text>
        <Text numberOfLines={2} className="font-semibold text-foreground" style={{ fontSize: HUE_STAT.captionPx, marginTop: HUE_STAT.captionTop }}>
          {caption}
        </Text>
      </View>
    </HueBlock>
  );
  if (!onPress) return tile;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ expanded: !!open }} className={cn('min-w-0 flex-1 active:opacity-80', className)}>
      {tile}
    </Pressable>
  );
}

/** A week as seven squares, filled on the days something happened. */
export function WeekSquares({ hue, title, days, className }: { hue: SectionHue; title: string; days: readonly WeekSquare<BlockIcon>[]; className?: string }) {
  const { face, on } = useBlockColours(hue);
  const lettering = useSketchHeading();
  const corners = cornersStyle(WEEK_SQUARES.corners);
  return (
    <HueBlock hue={hue} className={className}>
      <Text accessibilityRole="header" className="font-heading font-semibold text-foreground" style={[{ fontSize: WEEK_SQUARES.titlePx }, lettering]}>
        {title}
      </Text>
      <View className="flex-row" style={{ gap: WEEK_SQUARES.gap, marginTop: WEEK_SQUARES.top }}>
        {days.map(({ key, letter, label, Icon }) => (
          <View key={key} accessible accessibilityLabel={label} className="flex-1 items-center" style={{ gap: WEEK_SQUARES.letterGap }}>
            <View
              className="items-center justify-center"
              style={[{ width: WEEK_SQUARES.box, height: WEEK_SQUARES.box }, boxLine(WEEK_SQUARES.line, on, corners), Icon ? { backgroundColor: on } : null]}
            >
              {Icon && <Icon size={WEEK_SQUARES.iconPx} color={face} strokeWidth={2.1} />}
            </View>
            <Text className="font-semibold text-foreground" style={{ fontSize: WEEK_SQUARES.letterPx }}>
              {letter}
            </Text>
          </View>
        ))}
      </View>
    </HueBlock>
  );
}

/** One number over a week, a bar a day. */
export function WeekBars({ hue, title, note, bars, className }: WeekBarsProps & { className?: string }) {
  const { pop, look } = useThemeMaterial();
  const { face } = useBlockColours(hue);
  const lettering = useSketchHeading();
  const corners = cornersStyle(WEEK_BARS.corners);
  return (
    <Card plain className={cn('gap-0', className)} style={{ paddingHorizontal: WEEK_BARS.padX, paddingVertical: WEEK_BARS.padY }}>
      <View className="flex-row items-baseline justify-between gap-3">
        <Text accessibilityRole="header" className="font-heading font-semibold text-foreground" style={[{ fontSize: WEEK_BARS.titlePx }, lettering]}>
          {title}
        </Text>
        <Text className="font-medium text-muted-foreground" style={{ fontSize: WEEK_BARS.notePx, fontVariant: ['tabular-nums'] }}>
          {note}
        </Text>
      </View>
      <View className="flex-row items-end" style={{ gap: WEEK_BARS.gap, height: WEEK_BARS.height, marginTop: WEEK_BARS.top }}>
        {bars.map(({ key, letter, label, share, today }) => (
          <View key={key} accessible accessibilityLabel={label} className="flex-1 items-center" style={{ gap: WEEK_BARS.letterGap }}>
            <View
              className={cn('w-full', share == null && 'bg-muted')}
              style={[{ height: weekBarPx(share) }, pop ? boxLine(WEEK_BARS.line, look.ink, corners) : corners, share == null ? null : { backgroundColor: face }]}
            />
            <Text className={today ? 'font-bold text-foreground' : 'text-muted-foreground'} style={{ fontSize: WEEK_BARS.letterPx }}>
              {letter}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}
