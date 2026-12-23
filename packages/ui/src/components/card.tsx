// HOUP-68: native port of apps/web/src/components/ui/card.tsx. `:has()`-based
// sibling logic (footer padding when one exists, first/last-image rounding)
// has no RN equivalent — each slot now owns its own spacing directly instead
// (H4: still exactly one border level for the whole card).
//
// HOUP-132: the resting box-shadow is now the theme's `--card-shadow`
// (useThemeMaterial()), not a flat `shadow-sm` — themes "own... shadow"
// (Hearth §10) the same way they own hue/radius/texture. A `"none"` shadow
// composes fine as an RN boxShadow value (an explicit no-shadow, not a style
// prop that needs omitting).
import * as React from 'react';
import { Text, View, type TextProps, type ViewProps } from 'react-native';
import { cn } from '../lib/cn';
import { kitFaceStyle } from '../lib/kit-face';
import { useThemeMaterial } from '../theme/theme-provider';
import { useSketchBox } from '../theme/sketch';
import { ArriveView } from './arrive';
import { EdgeLight } from './edge-light';
import { RowHost } from './row-host';

export interface CardProps extends ViewProps {
  size?: 'default' | 'sm';
  /** The section this card belongs to: under the edge light (Graphite) its hue lights the card's corner and top edge. */
  sectionId?: string;
  /** Pop: stays white (a dark panel at night) whatever tiles its rows wear, for a card whose rows come and go. */
  plain?: boolean;
}

function Card({ className, size = 'default', style, children, sectionId, plain, ...props }: CardProps) {
  const material = useThemeMaterial();
  // Marker sketch: an ink outline and a colour block (theme/sketch.tsx).
  const sketch = useSketchBox({ plain, className });
  return (
    <ArriveView
      className={cn(
        'flex flex-col gap-4 overflow-hidden rounded-xl border border-border/60 bg-card py-4',
        size === 'sm' && 'gap-3 py-3',
        className
      )}
      style={[{ boxShadow: material.cardShadow }, kitFaceStyle(material.kit.face), sketch.style, style]}
      {...props}
    >
      {sectionId ? <EdgeLight sectionId={sectionId} /> : null}
      {/* A card clips its rows: a swiped row's fill reaches its sides and the card's corners cut it (HOUP-774). */}
      <sketch.Group>
        <RowHost>{children}</RowHost>
      </sketch.Group>
    </ArriveView>
  );
}

/**
 * A bare card box for screens that style their own card (rounded-3xl,
 * border, bg-card): it adds the theme's card shadow and, under Marker sketch
 * and Pop, the outline, fill and hard shadow, with no padding of its own.
 */
function CardBox({ style, children, ...props }: ViewProps) {
  const material = useThemeMaterial();
  const { className } = props as { className?: string };
  const sketch = useSketchBox({ className });
  // A block of its page like Card (HOUP-783): it moves with the page's arrive. As a plain View, Costs snapped in.
  // Only a box that clips its rows is their place (HOUP-774): in one that does not, a fill out to its sides would show past its corners.
  const clips = /\boverflow-hidden\b/.test(className ?? '');
  return (
    <ArriveView style={[{ boxShadow: material.cardShadow }, kitFaceStyle(material.kit.face), sketch.style, style]} {...props}>
      <sketch.Group>
        <RowHost off={!clips}>{children}</RowHost>
      </sketch.Group>
    </ArriveView>
  );
}

function CardHeader({ className, ...props }: ViewProps) {
  return <View className={cn('flex flex-col gap-1 px-4', className)} {...props} />;
}

function CardTitle({ className, ...props }: TextProps) {
  return <Text className={cn('font-heading text-title font-medium text-foreground', className)} {...props} />;
}

function CardDescription({ className, ...props }: TextProps) {
  return <Text className={cn('text-body text-muted-foreground', className)} {...props} />;
}

function CardAction({ className, ...props }: ViewProps) {
  return <View className={cn('absolute right-4 top-4', className)} {...props} />;
}

function CardContent({ className, ...props }: ViewProps) {
  return <View className={cn('px-4', className)} {...props} />;
}

function CardFooter({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn('flex-row items-center border-t border-border/60 bg-muted/50 p-4', className)}
      {...props}
    />
  );
}

export { Card, CardBox, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent };
