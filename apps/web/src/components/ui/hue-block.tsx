'use client';

// A bright block in one hue, and the two things drawn on it: a number tile
// (HueStat) and a week in seven squares (WeekSquares). WeekBars is a week in
// bars on a plain card. Under Pop it is a
// sticker in the hue with its deep shade as the drop, lettered in ink. In the
// other themes it wears the hue's own tile colours. Numbers are core
// hue-block.ts. Phone twin: packages/ui/src/components/hue-block.tsx.
import type { CSSProperties, ReactNode } from 'react';
import { HUE_BLOCK, HUE_STAT, WEEK_BARS, WEEK_SQUARES, hueSwatch, weekBarPx, popDropShadow, popTile, themeKit, themeHueScheme, type HueBlockSize, type HueStatProps, type SectionHue, type WeekBarsProps, type WeekSquare } from '@homeup/core';
import { useTheme } from '@/components/theme-provider';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type BlockIcon = React.ComponentType<{ className?: string; strokeWidth?: number; style?: CSSProperties }>;

const px = (corners: readonly number[]) => corners.map((c) => `${c}px`).join(' ');
const boxed = (size: number): CSSProperties => ({ width: size, height: size, flex: 'none' });

/** Pop's own heavy face, for the title and the number. */
const POP_LETTERING: CSSProperties = { fontFamily: 'var(--pop-font)', fontWeight: 400 };

/** The block's colours: its face, what is drawn on it, and the drop (none off Pop). */
function useBlockColours(hue: SectionHue): { face: string; on: string; text?: string; drop?: string; ink?: string; lettering?: CSSProperties } {
  const { theme } = useTheme();
  const { look } = themeKit(theme);
  if (look) {
    const tile = popTile(hue, look);
    return { face: tile.cardFill, on: look.ink, text: look.ink, drop: tile.cardShadow, ink: look.ink, lettering: POP_LETTERING };
  }
  const swatch = hueSwatch(hue, themeHueScheme(theme));
  return { face: swatch.tile, on: swatch.glyph };
}

export function HueBlock({ hue, size = 'card', className, children }: { hue: SectionHue; size?: HueBlockSize; className?: string; children: ReactNode }) {
  const { face, text, drop, ink } = useBlockColours(hue);
  const S = HUE_BLOCK[size];
  return (
    <div
      data-slot="hue-block"
      className={className}
      style={{
        background: face,
        color: text,
        borderRadius: px(S.corners),
        padding: `${S.padY}px ${S.padX}px`,
        border: ink ? `${HUE_BLOCK.line}px solid ${ink}` : undefined,
        boxShadow: drop ? popDropShadow(S.drop, drop) : undefined,
      }}
    >
      {children}
    </div>
  );
}

/** A number on a tile of its own colour: "Steps, 8,420, a day, on average". With `onPress` it is a button. */
export function HueStat({ hue, Icon, label, value, caption, onPress, open, className }: HueStatProps<BlockIcon> & { className?: string }) {
  const { on, lettering } = useBlockColours(hue);
  const tile = (
    <HueBlock hue={hue} size="tile" className={cn('min-w-0', onPress ? 'h-full' : className)}>
      <p className="flex items-center font-semibold" style={{ gap: HUE_STAT.iconGap, fontSize: HUE_STAT.labelPx }}>
        <Icon style={{ ...boxed(HUE_STAT.iconPx), color: on }} strokeWidth={2.1} />
        <span className="truncate">{label}</span>
      </p>
      <p className="truncate font-heading font-semibold tabular-nums" style={{ fontSize: HUE_STAT.valuePx, lineHeight: 1.2, marginTop: HUE_STAT.valueTop, ...lettering }}>
        {value}
      </p>
      <p className="font-semibold" style={{ fontSize: HUE_STAT.captionPx, marginTop: HUE_STAT.captionTop }}>
        {caption}
      </p>
    </HueBlock>
  );
  if (!onPress) return tile;
  return (
    <button type="button" onClick={onPress} aria-expanded={!!open} className={cn('min-w-0 text-left', className)}>
      {tile}
    </button>
  );
}

/** A week as seven squares, filled on the days something happened. */
export function WeekSquares({ hue, title, days, className }: { hue: SectionHue; title: string; days: readonly WeekSquare<BlockIcon>[]; className?: string }) {
  const { face, on, lettering } = useBlockColours(hue);
  return (
    <HueBlock hue={hue} className={className}>
      <p role="heading" aria-level={2} className="font-heading font-semibold" style={{ fontSize: WEEK_SQUARES.titlePx, lineHeight: 1.2, ...lettering }}>
        {title}
      </p>
      <ul className="grid grid-cols-7" style={{ gap: WEEK_SQUARES.gap, marginTop: WEEK_SQUARES.top }}>
        {days.map(({ key, letter, label, Icon }) => (
          <li key={key} className="grid justify-items-center font-semibold" style={{ gap: WEEK_SQUARES.letterGap, fontSize: WEEK_SQUARES.letterPx }}>
            <span aria-hidden className="grid place-items-center" style={{ ...boxed(WEEK_SQUARES.box), borderRadius: px(WEEK_SQUARES.corners), border: `${WEEK_SQUARES.line}px solid ${on}`, background: Icon ? on : undefined, color: face }}>
              {Icon && <Icon style={boxed(WEEK_SQUARES.iconPx)} strokeWidth={2.1} />}
            </span>
            <span aria-hidden>{letter}</span>
            <span className="sr-only">{label}</span>
          </li>
        ))}
      </ul>
    </HueBlock>
  );
}

/** One number over a week, a bar a day. */
export function WeekBars({ hue, title, note, bars, className }: WeekBarsProps & { className?: string }) {
  const { face, ink, lettering } = useBlockColours(hue);
  return (
    <Card className={cn('gap-0', className)} style={{ padding: `${WEEK_BARS.padY}px ${WEEK_BARS.padX}px` }}>
      <div className="flex items-baseline justify-between gap-3">
        <p role="heading" aria-level={2} className="font-heading font-semibold text-foreground" style={{ fontSize: WEEK_BARS.titlePx, ...lettering }}>
          {title}
        </p>
        <p className="font-medium tabular-nums text-muted-foreground" style={{ fontSize: WEEK_BARS.notePx }}>
          {note}
        </p>
      </div>
      <ul className="grid grid-cols-7 items-end" style={{ gap: WEEK_BARS.gap, height: WEEK_BARS.height, marginTop: WEEK_BARS.top }}>
        {bars.map(({ key, letter, label, share, today }) => (
          <li key={key} title={label} className={cn('grid justify-items-center', today ? 'font-bold text-foreground' : 'text-muted-foreground')} style={{ gap: WEEK_BARS.letterGap, fontSize: WEEK_BARS.letterPx }}>
            <span
              aria-hidden
              className={cn('block w-full', share == null && 'bg-muted')}
              style={{ height: weekBarPx(share), borderRadius: px(WEEK_BARS.corners), border: ink ? `${WEEK_BARS.line}px solid ${ink}` : undefined, background: share == null ? undefined : face }}
            />
            <span aria-hidden>{letter}</span>
            <span className="sr-only">{label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
