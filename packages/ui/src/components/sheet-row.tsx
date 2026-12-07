// Sheets in Pop (Guy's pick D, Dec 6): pop-over sheets and their lists stop
// looking bald. Three parts, all Pop only (other themes keep their look):
// - SheetIconChip: a row's icon sits in a small chip in its section colour
//   (LeadingTile), or a neutral chip for actions with no section.
// - SheetChoiceRow: the picked row fills yellow (lemon at night) with a bold
//   label and an ink tick; the rest stay plain (audit rule: only the pick is
//   coloured).
// - SheetLabel: a group label is a small marker sticker.
// The sheet's tinted ground lives in BottomSheet. Web twin: CSS under
// `[data-theme^="pop-"]` in globals.css plus apps/web/src/components/ui/sheet-row.tsx.
import * as React from 'react';
import { Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { POP_INK, VAPOR } from '@homeup/core';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';
import { POP_FACE, usePopPage } from '../theme/sketch';
import { LeadingTile } from './leading-tile';
import { ListItem, ListItemContent, ListItemLeading, ListItemTitle, ListItemTrailing } from './list-item';
import { stickerStyle } from '../lib/sticker-style';

type Glyph = React.ComponentType<{ size?: number; color?: string; className?: string; strokeWidth?: number }>;

/** Pop's picked-row fill: yellow by day, lemon at night. */
export const SHEET_PICK_FILL = { day: '#FFE14D', night: VAPOR.lemon } as const;

export function SheetIconChip({
  Icon,
  sectionId,
  tone,
  className,
}: {
  Icon: Glyph;
  /** Section whose colour the chip wears. */
  sectionId?: string;
  /** No section: a neutral chip, or a pale red one for a destructive action. */
  tone?: 'neutral' | 'danger';
  /** Outside Pop: the bare icon's class (its colour). */
  className?: string;
}) {
  const material = useThemeMaterial();
  if (!material.pop) return <Icon size={16} className={className ?? 'text-muted-foreground'} />;
  if (sectionId) return <LeadingTile sectionId={sectionId} Icon={Icon as never} size="sm" />;
  const night = material.scheme === 'dark';
  const ink = night ? VAPOR.ink : POP_INK;
  const fill = tone === 'danger' ? (night ? VAPOR.pink : '#FFD0D4') : night ? VAPOR.sub : '#EDEDED';
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ ...stickerStyle({ fill, line: 2, ink, drop: [2, 2], shape: 14 }, night), width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon size={15} color={ink} strokeWidth={2.1} />
    </View>
  );
}

/** The fill, text colour and ink for a picked sheet row, or null outside Pop. */
export function useSheetPick(): { fill: string; ink: string } | null {
  const material = useThemeMaterial();
  if (!material.pop) return null;
  const night = material.scheme === 'dark';
  return { fill: night ? SHEET_PICK_FILL.night : SHEET_PICK_FILL.day, ink: night ? VAPOR.ink : POP_INK };
}

/** The ink tick on a picked row (Pop), or the plain primary check elsewhere. */
export function SheetPickTick({ pick }: { pick: { ink: string } | null }) {
  if (!pick) return <Check size={16} className="text-primary" />;
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: pick.ink, alignItems: 'center', justifyContent: 'center' }}>
      <Check size={14} strokeWidth={3} color="#FFFFFF" />
    </View>
  );
}

/** One choice in a picker sheet (range, filter, sort): leading chip, label, a tick on the pick. */
export function SheetChoiceRow({
  label,
  selected,
  onPress,
  leading,
  trailing,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const pick = useSheetPick();
  const on = selected && pick;
  return (
    <ListItem
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className="items-center"
      style={on ? { backgroundColor: pick.fill } : undefined}
    >
      {leading && <ListItemLeading className="mt-0">{leading}</ListItemLeading>}
      <ListItemContent>
        <ListItemTitle className={selected && !pick ? 'text-primary' : undefined} style={on ? { color: pick.ink, fontWeight: '700' } : undefined}>
          {label}
        </ListItemTitle>
      </ListItemContent>
      <ListItemTrailing>
        {trailing}
        {selected ? <SheetPickTick pick={pick} /> : <View className="w-4" />}
      </ListItemTrailing>
    </ListItem>
  );
}

/** A group label inside a sheet: a small marker sticker in Pop, the micro label elsewhere. */
export function SheetLabel({ children, className }: { children: string; className?: string }) {
  const material = useThemeMaterial();
  const page = usePopPage();
  if (!material.pop) return <Text className={cn('px-4 pb-1.5 pt-1 text-micro-label uppercase text-muted-foreground', className)}>{children}</Text>;
  const night = material.scheme === 'dark';
  return (
    <View className={cn('flex-row px-4 pb-2 pt-2', className)}>
      <View style={{ backgroundColor: night ? VAPOR.lemon : page.tints.markLabel, paddingHorizontal: 8, paddingVertical: 2, transform: [{ rotate: '-1.5deg' }] }}>
        <Text style={[POP_FACE, { fontSize: 12, letterSpacing: 0.7, color: night ? VAPOR.ink : POP_INK }]}>{children.toUpperCase()}</Text>
      </View>
    </View>
  );
}
