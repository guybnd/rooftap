// HOUP-68: native port of apps/web/src/components/ui/button.tsx. Web-only
// mechanisms with no RN/NativeWind equivalent (`[&_svg]` descendant
// selectors, `aria-invalid`/`aria-expanded` attribute variants, `in-data-*`
// button-group context) are dropped rather than blindly ported — re-expressed
// below as plain size/variant-driven className switches instead.
import * as React from 'react';
import { Pressable, Text, type PressableProps } from 'react-native';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { PopPressable, StickerPressable, type PopPressableProps } from '../primitives/pop-press';
import { POP_FACE, SKETCH_LINE, SKETCH_PILL_CORNERS, popSticker, usePopBlock, usePopPage } from '../theme/sketch';
import { PopOnBlockContext, popBlockInk } from '../theme/pop-ink';
import { Text as UiText } from './text';
import { boxLine } from '../lib/ink-line';
import { inkClassName } from '../lib/pop-ink-class';
import { BUTTON_TONES as T, hardDropOf, popDropShadow, type PopLook } from '@homeup/core';
import { cacheByLook } from '../lib/key-cache';
import { useThemeMaterial } from '../theme/theme-provider';

/** An icon child of a Pop sticker button, recoloured as its label: ink (a Text child gets it from PopOnBlockContext); `off` is the pale label colour of a button that is off. */
function inkIcon(child: React.ReactElement, look: PopLook, off: string | null): React.ReactElement {
  if (child.type === Text || child.type === UiText) return child;
  const light = inkClassName((child.props as { className?: unknown }).className);
  if (!light) return child;
  return React.cloneElement(child as React.ReactElement<{ className?: string; color?: string }>, { className: light.className, color: off ?? (light.soft ? look.inkSoft : look.ink) });
}

const popPrimaryText = cacheByLook((look) => ({ ...POP_FACE, color: look.ink, fontWeight: '400' }) as const);

// The tones are core part-looks.ts, shared with the web; the press is here.
const buttonVariants = cva(
  'flex-row shrink-0 items-center justify-center gap-1.5 rounded-lg border border-transparent active:translate-y-px disabled:opacity-50',
  {
    variants: {
      variant: {
        default: [T.default.box, 'active:bg-primary/80'],
        outline: [T.outline.box, 'active:bg-muted'],
        secondary: [T.secondary.box, 'active:bg-secondary/80'],
        ghost: 'active:bg-muted',
        destructive: [T.destructive.box, 'active:bg-destructive/20'],
        link: '',
      },
      size: {
        default: 'h-8 px-2.5',
        xs: 'h-6 px-2',
        // M2 44px floor: sm was h-7 (28dp), the app default and under every
        // touch floor. Raised to h-9 (36dp); callers that need the old
        // visual footprint should add hitSlop rather than go smaller.
        sm: 'h-9 px-2.5',
        lg: 'h-9 px-2.5',
        icon: 'size-8',
        'icon-xs': 'size-6',
        'icon-sm': 'size-9',
        'icon-lg': 'size-9',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  }
);

const buttonTextVariants = cva('text-sm font-medium', {
  variants: {
    variant: {
      default: T.default.text,
      outline: T.outline.text,
      secondary: T.secondary.text,
      ghost: T.ghost.text,
      destructive: T.destructive.text,
      link: [T.link.text, 'underline'],
    },
    size: {
      default: '',
      xs: 'text-xs',
      sm: 'text-[0.8rem]',
      lg: '',
      icon: '',
      'icon-xs': '',
      'icon-sm': '',
      'icon-lg': '',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

export interface ButtonProps extends PressableProps, VariantProps<typeof buttonVariants> {
  className?: string;
  textClassName?: string;
  children?: React.ReactNode;
}

function Button({
  className,
  textClassName,
  variant = 'default',
  size = 'default',
  hitSlop,
  children,
  style,
  onPressIn,
  onPressOut,
  ...props
}: ButtonProps) {
  // Marker sketch (Hearth 10.4): primary and quiet buttons get an ink
  // outline and a hard drop.
  const material = useThemeMaterial();
  const sketchKind = !material.sketch ? null : variant === 'default' ? 'primary' : variant === 'outline' || variant === 'secondary' ? 'quiet' : null;
  // Pop and Marker (Hearth 8.2, theme kit press 'sink' or 'snap'): a sticker
  // button sinks onto its drop (PopPressable moves it on the UI thread, so a
  // press never re-renders it). Pop springs; Marker snaps, as it always did.
  const popSinks = (material.kit.press === 'sink' || material.kit.press === 'snap') && !!sketchKind;
  const page = usePopPage();
  // Pop (Hearth 10.5): stickers. The main button is filled with the page's
  // accent and lettered in ink; quiet ones wear the page's button tint.
  // Vapor (night): the main button lemon, quiet ones cyan, both lettered in
  // ink; inside a bright block a quiet button is white with ink text (an ink
  // fill there hid its label, Guy's About and Groceries shots, Dec 5).
  const block = usePopBlock();
  const { look } = page;
  const quietInDarkBlock = look.dark && sketchKind === 'quiet' && !!block;
  // Pop, disabled (audit pick offsys A): a dashed outline, no fill, no
  // shadow, so it reads as off and never as a muddy fill at night.
  const popOff = material.pop && sketchKind && props.disabled;
  // Its label sits on the ground, so at night it is pale, not ink (ink on
  // the dark ground could not be read); on a bright block it stays ink.
  // A label passed as its own Text and an icon take the same colour ("Invite").
  const popOffColor = popOff ? (block ? look.ink : look.line) : null;
  const popOffText = popOffColor ? { color: popOffColor } : undefined;
  const offInk = React.useMemo(() => (popOffColor ? { ink: { color: popOffColor }, soft: { color: popOffColor } } : null), [popOffColor]);
  const popText = popOffText ??
    (material.pop && sketchKind === 'primary'
      ? popPrimaryText(look)
      : material.pop && look.dark && sketchKind === 'quiet'
        ? { color: look.ink }
        : undefined);
  // A lit Pop sticker (the day's main button, any night button) letters
  // everything in ink: a label passed as its own Text through PopOnBlockContext, an
  // icon through its colour. Callers often pass text-primary-foreground (white),
  // which could not be read on lime or yellow (Guy's Start cooking shot, Dec 6).
  const popLit = material.pop && sketchKind && !popOff && (look.dark || sketchKind === 'primary');
  const popFill = sketchKind === 'primary' ? page.tints.main : quietInDarkBlock ? look.onBlock : page.tints.buttonFill;
  // Kept between draws (same values, same object), so the sticker press does
  // not flatten and fingerprint a new style on every draw.
  const { pop: isPop, ink: sketchInk, sketchSurface, sketchPrimary } = material;
  const sketchStyle = React.useMemo(
    () =>
      popOff
        ? { ...popSticker('transparent', look, block ? look.ink : look.line), borderStyle: 'dashed' as const, backgroundColor: 'transparent', boxShadow: 'none', transform: [], opacity: 1 }
        : isPop && sketchKind
        ? popSticker(popFill, look)
        : sketchKind
        ? {
            ...boxLine(SKETCH_LINE, sketchInk, SKETCH_PILL_CORNERS),
            // The fill goes in the style, not only the class: the shared press paints it on its face layer.
            backgroundColor: sketchKind === 'quiet' ? sketchSurface : sketchPrimary,
            boxShadow: sketchKind === 'primary' ? hardDropOf(0, 4, sketchInk) : popDropShadow('m', sketchInk),
          }
        : null,
    [popOff, isPop, sketchKind, popFill, look, block, sketchInk, sketchSurface, sketchPrimary]
  );
  const rootStyle = React.useMemo(() => (sketchStyle && typeof style !== 'function' ? [sketchStyle, style] : style), [sketchStyle, style]);
  // M2 44px floor: `xs`/`icon-xs` are 24dp visual and `sm`/`icon-sm` are 36dp
  // visual (deliberately, to stay compact in header rows/quick-add controls)
  // - hitSlop closes the remaining gap to a >=44px touch target without
  // growing the visual footprint further.
  const compactHitSlop =
    size === 'xs' || size === 'icon-xs' ? 10 : size === 'sm' || size === 'icon-sm' ? 4 : undefined;
  const rootProps = {
    className: cn(buttonVariants({ variant, size }), className),
    accessibilityRole: 'button' as const,
    hitSlop: hitSlop ?? compactHitSlop,
    style: rootStyle,
    onPressIn,
    onPressOut,
    ...props,
  };
  // Under Pop and Marker a sticker button sinks onto its drop (Hearth 8.2). The children
  // stay inline here, behind their `typeof` checks, so the raw text scan can
  // see that a bare string is wrapped in Text.
  // Marker's main button dims to 80% under the finger, as its `active:bg-primary/80` class did before the press was shared.
  // The press hides the drop behind a sunk face with a pressedFill, so only the ground shows through, as on main.
  const pressedFill = material.kit.press === 'snap' && sketchKind === 'primary' ? material.sketchPrimary.replace('rgb(', 'rgba(').replace(')', ', 0.8)') : undefined;
  const Root: React.ComponentType<PopPressableProps> = !popSinks || typeof style === 'function' ? Pressable : material.kit.press === 'snap' ? StickerPressable : PopPressable;
  return (
    <Root {...rootProps} {...(pressedFill && Root === StickerPressable ? { pressedFill } : null)}>
      {/* Vapor: every lit sticker is lettered in ink, so a label passed as
          its own Text (not a bare string) gets ink too. */}
      <PopOnBlockContext.Provider value={popLit ? popBlockInk(look) : offInk}>
      {(() => {
        // Wrap bare string/number children — RN throws "Text strings must be
        // rendered within a <Text> component" for raw text in a Pressable.
        // Interpolated labels like `{cond ? 'Hide' : 'Show'} completed ({n})`
        // arrive as an ARRAY of strings, so the old lone-string check missed
        // them. All-text children coalesce into ONE Text (separate wrappers
        // would put the Pressable's gap between words); mixed children (icon +
        // label) wrap only their text parts.
        const kids = React.Children.toArray(children);
        const textCls = cn(buttonTextVariants({ variant, size }), textClassName);
        if (kids.length > 0 && kids.every((k) => typeof k === 'string' || typeof k === 'number')) {
          return (
            <Text className={textCls} style={popText}>
              {kids.join('')}
            </Text>
          );
        }
        return kids.map((child, i) =>
          typeof child === 'string' || typeof child === 'number' ? (
            <Text key={i} className={textCls} style={popText}>{child}</Text>
          ) : (popLit || popOffColor) && React.isValidElement(child) ? (
            inkIcon(child, look, popOffColor)
          ) : (
            child
          )
        );
      })()}
      </PopOnBlockContext.Provider>
    </Root>
  );
}

export { Button, buttonVariants, buttonTextVariants };
