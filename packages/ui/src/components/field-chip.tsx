// A ringed chip that shows one guessed field (type, folder, end date, tag) and
// opens what changes it on a tap: the phone twin of apps/web
// components/ui/field-chip.tsx. A quiet ring on a dim fill, never a sticker. A
// set field wears the theme's chip ring (Pop: the page's button colour, as the
// add-a-file mock does); an empty one a faint ring and "+ Label". The `ghost`
// tone is the same ring with no fill, for a quiet action beside a card's title;
// `good` is its filled mint partner, for the action that says all is well.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';
import { POP_ON_BLOCK_FILL, usePopBlock, usePopPage } from '../theme/sketch';
import { usePopBlockIconInk } from '../theme/pop-ink';
import { Text } from './text';
import type { IconComponent } from '../icons';

/** An empty chip's faint ring under Pop, so the set ones lead (the add-a-file mock's own at night). */
const CHIP_RIM_NIGHT = '#5B3A8A';
const CHIP_RIM_DAY = '#BDBDC4';

export interface FieldChipProps {
  label: string;
  icon?: IconComponent;
  /** The field holds a guess or a value; false for a chip that only offers to add one. */
  set?: boolean;
  tone?: 'field' | 'ghost' | 'good';
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}

export function FieldChip({ label, icon: Icon, set = false, tone = 'field', disabled, onPress, accessibilityLabel }: FieldChipProps) {
  const material = useThemeMaterial();
  const page = usePopPage();
  // On a bright block (a night card with one lead tile) text turns to ink, so
  // the chip's fill turns white and its icon takes the same ink.
  const block = usePopBlock();
  const iconInk = usePopBlockIconInk(false);
  const ring = !material.pop || block || tone === 'good' ? undefined : set ? page.button : page.night ? CHIP_RIM_NIGHT : CHIP_RIM_DAY;
  const action = tone !== 'field';
  const text = tone === 'good' ? 'text-success-foreground' : set || action ? 'text-foreground' : 'text-muted-foreground';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={action ? 6 : { top: 9, bottom: 9, left: 3, right: 3 }}
      className={cn('max-w-full', disabled && 'opacity-50')}
    >
      <View
        className={cn(
          'max-w-full flex-row items-center gap-1 rounded-full',
          tone === 'field' && ['h-[26px] bg-muted px-2.5', set ? 'border-ring' : 'border-border'],
          tone === 'ghost' && 'h-8 border-border px-3',
          tone === 'good' && 'h-8 border-transparent bg-success px-3'
        )}
        style={{
          borderWidth: 1.5,
          ...(ring ? { borderColor: ring } : null),
          ...(block && tone !== 'good' ? { borderColor: iconInk ?? undefined } : null),
          ...(block && tone === 'field' ? { backgroundColor: POP_ON_BLOCK_FILL } : null),
        }}
      >
        {Icon && <Icon size={action ? 14 : 12} {...(iconInk ? { color: iconInk } : { className: text })} />}
        <Text numberOfLines={1} className={cn('shrink font-semibold', action ? 'text-sm' : 'text-xs', text)}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
