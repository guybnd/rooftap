// A small sticker in the theme's picked colour (30 px, one icon and one or two
// words): the folder sheet's Automatic switch, Documents' Tidy, the types and
// folders to pick from. `on={false}` draws it quiet: off, or not the one picked. Web twin: apps/web
// components/ui/pick-chip.tsx.
import * as React from 'react';
import { ACCENT_WASH } from '@homeup/core';
import type { IconComponent } from '../icons';
import { cn } from '../lib/cn';
import { PopPressable } from '../primitives/pop-press';
import { PopOffBlock } from '../theme/pop-ink';
import { useThemeMaterial } from '../theme/theme-provider';
import { useStickerStyle } from './sticker';
import { Text } from './text';

export interface PickChipProps {
  Icon?: IconComponent;
  /** Another picture in front of the words, drawn in the chip's ink. */
  glyph?: (ink: string) => React.ReactNode;
  label: string;
  onPress: () => void;
  on?: boolean;
  /** What `on` says: a switch, or one of several to pick. Left out, a plain button. */
  role?: 'switch' | 'radio';
  /** What a press does, when the label does not say. */
  hint?: string;
}

const BOX = { height: 30, paddingHorizontal: 12, gap: 6, borderRadius: 16 } as const;

export function PickChip({ Icon, glyph, label, onPress, on = true, role, hint }: PickChipProps) {
  const { look, pop } = useThemeMaterial();
  const fill = look.dark ? look.blocks[look.fixed.accent] : look.today;
  const sticker = useStickerStyle({ fill, drop: pop ? 's' : 'none', line: pop ? 2 : 0, shape: 16 });
  const lit = on && pop;
  const style = React.useMemo(() => [BOX, lit ? sticker : null], [lit, sticker]);
  return (
    <PopPressable
      onPress={onPress}
      // 30 px to the eye, 44 to the finger.
      hitSlop={7}
      accessibilityRole={role ?? 'button'}
      accessibilityState={role ? { checked: on } : undefined}
      accessibilityLabel={label}
      accessibilityHint={hint}
      className={cn('flex-row items-center self-start', !lit && (on ? ACCENT_WASH.box : 'bg-muted'))}
      style={style}
    >
      <PopOffBlock>
        {Icon && <Icon size={14} color={lit ? look.ink : undefined} className={lit ? undefined : on ? ACCENT_WASH.text : 'text-foreground'} />}
        {glyph?.(lit ? look.ink : look.text)}
        <Text className={cn('font-semibold', on && !lit ? ACCENT_WASH.text : 'text-foreground')} style={[{ fontSize: 13, fontVariant: ['tabular-nums'] }, lit ? { color: look.ink } : null]}>
          {label}
        </Text>
      </PopOffBlock>
    </PopPressable>
  );
}
