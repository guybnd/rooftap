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
import { Pressable, Text, View } from 'react-native';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { POP_INK, VAPOR } from '@homeup/core';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';
import { POP_FACE, usePopPage } from '../theme/sketch';
import { LeadingTile } from './leading-tile';
// Ui Text sets the theme's face (Pop's typeface); RN Text would fall back to the system font.
import { Text as UiText } from './text';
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

/**
 * One row of a sheet menu that goes somewhere (a screen's More sheet): icon
 * chip, label, an optional hint line and value, and a chevron. It is a
 * ListItem, so it presses like every row (Hearth 8.2). Wrap the rows in
 * `ListGroup bordered={false}` for the dividers.
 */
export function SheetLinkRow({
  Icon,
  label,
  hint,
  value,
  onPress,
}: {
  Icon: Glyph;
  label: string;
  hint?: string;
  value?: string;
  onPress: () => void;
}) {
  return (
    <ListItem onPress={onPress} accessibilityRole="button" className="items-center">
      <ListItemLeading className="mt-0">
        <SheetIconChip Icon={Icon} />
      </ListItemLeading>
      <ListItemContent>
        {/* A menu label wraps, as the old menu rows did, and keeps the body weight. */}
        <ListItemTitle numberOfLines={0} className="font-normal">{label}</ListItemTitle>
        {hint ? <UiText className="text-caption text-muted-foreground">{hint}</UiText> : null}
      </ListItemContent>
      <ListItemTrailing>
        {value ? <UiText className="text-sm text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>{value}</UiText> : null}
        <ChevronRight size={14} className="text-muted-foreground" />
      </ListItemTrailing>
    </ListItem>
  );
}

/**
 * One action in a sheet menu (a screen's overflow menu, a row's quick menu):
 * an optional icon, the label, an optional trailing value, and a tick on the
 * current choice. Every such menu draws its rows with this.
 */
export function SheetMenuItem({
  icon,
  label,
  trailing,
  onPress,
  active,
  danger,
  disabled,
  compact,
}: {
  icon?: React.ReactNode;
  label: string;
  trailing?: React.ReactNode;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** A small popover menu (the Assistant bubble's): a fixed 44 dp row and a smaller label. */
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      onPress={onPress}
      disabled={disabled}
      className={cn(
        'flex-row items-center justify-between gap-2',
        compact ? 'h-11 rounded-xl px-2.5 active:bg-muted' : 'rounded-lg px-3 py-2.5',
        disabled && 'opacity-40'
      )}
    >
      <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
        {icon}
        <UiText className={cn('shrink', compact ? 'text-sm font-medium' : 'text-body', danger ? 'font-medium text-destructive' : 'text-foreground')}>{label}</UiText>
      </View>
      {trailing || active ? (
        <View className="flex-row items-center gap-1.5">
          {trailing}
          {active ? <Check size={16} className="text-primary" /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

/** The current value of a sheet menu row that opens a sub-panel: muted text and a chevron. */
export function SheetMenuValue({ children }: { children: string }) {
  return (
    <View className="flex-row items-center gap-1">
      <UiText numberOfLines={1} className="max-w-[9rem] text-body text-muted-foreground">
        {children}
      </UiText>
      <ChevronRight size={14} className="text-muted-foreground" />
    </View>
  );
}

/** The row that leads back from a sheet menu's sub-panel to the menu. */
export function SheetBackRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Back from ${label}`} className="flex-row items-center gap-2 rounded-lg px-3 py-2.5">
      <ChevronLeft size={16} className="text-muted-foreground" />
      <UiText className="text-body font-medium text-foreground">{label}</UiText>
    </Pressable>
  );
}

/** A hairline between groups of a sheet menu. */
export function SheetMenuDivider({ className }: { className?: string }) {
  return <View className={cn('my-1 h-px bg-border', className)} />;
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
