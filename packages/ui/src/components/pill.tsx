// HOUP-68: native port of apps/web/src/components/ui/pill.tsx.
import * as React from 'react';
import { Platform, Text, View, type TextProps, type ViewProps } from 'react-native';
import { cva, type VariantProps } from 'class-variance-authority';
import { PILL_TEXT_SIZES, PILL_TONES as T } from '@homeup/core';
import { cacheByLook } from '../lib/key-cache';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';

const pillVariants = cva('w-fit shrink-0 flex-row items-center gap-1 rounded-full border px-2', {
  variants: {
    variant: {
      default: T.default.box,
      outline: T.outline.box,
      primary: T.primary.box,
      muted: T.muted.box,
      destructive: T.destructive.box,
    },
    size: {
      default: 'py-0.5',
      sm: 'px-1.5 py-px',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

const pillTextStyle = Platform.OS === 'android' ? { includeFontPadding: false } : undefined;

// HOUP-297: explicit line height, NOT `leading-none`. The native pill has no
// fixed height (unlike web's `h-5` + flex centering), so the pill's height IS
// the Text line box — with line-height == font-size Android clips descenders
// ("Comments"/"In progress"/"one-off" bottom-clipped in both Axis themes).
// 1rem/0.9rem boxes make the default pill ≈20px tall, matching web's h-5 and
// PortalChip's documented hit-slop math (Hearth PC3).
const pillTextVariants = cva([PILL_TEXT_SIZES.default, 'font-medium leading-[1rem]'], {
  variants: {
    variant: {
      default: T.default.text,
      outline: T.outline.text,
      primary: T.primary.text,
      muted: T.muted.text,
      destructive: T.destructive.text,
    },
    size: { default: '', sm: [PILL_TEXT_SIZES.sm, 'leading-[0.9rem]'] },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

export interface PillProps extends ViewProps, VariantProps<typeof pillVariants> {
  children?: React.ReactNode;
  textClassName?: TextProps['className'];
}

// Vapor (audit bugs A): a tinted primary pill vanished on a cyan block ("1 to
// OK" on Assistant). At night a primary pill is a lemon sticker with ink text,
// which reads on bright blocks and on dark panels alike.
const darkPill = cacheByLook((look) => (look.blocks ? { box: { backgroundColor: look.blocks[look.fixed.main], borderColor: look.ink, borderWidth: 1.5 }, text: { color: look.ink } } : null));

function Pill({ className, textClassName, variant = 'default', size = 'default', children, style, ...props }: PillProps) {
  const { pop, look } = useThemeMaterial();
  const dark = pop && variant === 'primary' ? darkPill(look) : null;
  return (
    <View className={cn(pillVariants({ variant, size }), className)} style={dark ? [style, dark.box] : style} {...props}>
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text className={cn(pillTextVariants({ variant, size }), textClassName)} style={dark ? [pillTextStyle, dark.text] : pillTextStyle}>
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

export { Pill, pillVariants, pillTextVariants, pillTextStyle };
