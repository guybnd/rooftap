// HOUP-836: one row of "Assigned to this place" (and, with Cars, HOUP-873,
// "Assigned to this car"): what is assigned, tap to open it, take it off,
// and chips to assign one more (a sheet can't open another sheet). Cost lines
// also carry what they are for the place (Rent, Mortgage, Building fees). The
// data and the rules come from core usePlace; this only draws them.
// Web twin: apps/web/src/components/assets/assigned-row.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { X } from '@homeup/ui/src/icons';
import { ASSET_LINK_ROLE_LABEL, assignablePickerChoices, placeChipFill, type AssetLinkRole, type AssignableItem, type SectionHue } from '@homeup/core';
import { ChoiceChips, Input, LeadingTile, PropertyRow, Text, haptics, type LeadingTileIcon, memoRow } from '@homeup/ui';

const roleChoices = (roles: readonly AssetLinkRole[]) => [{ value: '' as const, label: 'Other' }, ...roles.map((r) => ({ value: r, label: ASSET_LINK_ROLE_LABEL[r] }))];

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const AssignedRow = memoRow(AssignedRowView);

function AssignedRowView({
  id,
  sectionId,
  hue,
  Icon,
  label,
  value,
  linked,
  candidates,
  pickLabel,
  onOpen,
  onAssign,
  onRemove,
  onRole,
  roles = [],
}: {
  id: string;
  sectionId: string;
  /** A hue to wear instead of the section's (the mock's lime Cost lines tile). */
  hue?: SectionHue;
  Icon: LeadingTileIcon;
  label: string;
  value: string;
  linked: readonly AssignableItem[];
  candidates: readonly AssignableItem[];
  /** "From Costs", "From Insurance", "From To-dos". */
  pickLabel: string;
  onOpen: (item: AssignableItem) => void;
  onAssign: (itemId: string) => void;
  onRemove: (item: AssignableItem) => void;
  /** Cost lines only: change what a line is for the place. */
  onRole?: (item: AssignableItem, role: AssetLinkRole | null) => void;
  /** The roles a cost line can take on this kind of thing (core ASSET_COST_ROLES). */
  roles?: readonly AssetLinkRole[];
}) {
  const [query, setQuery] = React.useState('');
  const choices = assignablePickerChoices(candidates, query);
  return (
    <PropertyRow id={id} leading={<LeadingTile sectionId={sectionId} hue={hue} Icon={Icon} size="sm" />} label={label} value={value} valueSet={linked.length > 0}>
      <View className="gap-2">
        {linked.map((item) => (
          <View key={item.id} className="gap-1.5">
            <View className="min-h-9 flex-row items-center gap-2">
              <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.title}`} onPress={() => onOpen(item)} className="min-w-0 flex-1 flex-row items-center gap-2">
                <Text numberOfLines={1} className="shrink text-sm font-medium text-foreground">
                  {item.title}
                </Text>
                {!!item.value && (
                  <Text className="ml-auto shrink-0 text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                    {item.value}
                  </Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Take ${item.title} off`}
                onPress={() => {
                  haptics.remove();
                  onRemove(item);
                }}
                hitSlop={8}
                className="p-1"
              >
                <X size={16} className="text-muted-foreground" />
              </Pressable>
            </View>
            {onRole && <ChoiceChips sticker={placeChipFill('role')} options={roleChoices(roles)} value={item.role ?? ''} onChange={(r) => onRole(item, r || null)} accessibilityLabel={`What ${item.title} is for`} />}
          </View>
        ))}
        {candidates.length > 0 ? (
          <View className="gap-2">
            <Text className="text-xs text-muted-foreground">{pickLabel}</Text>
            <ChoiceChips options={choices.map((x) => ({ value: x.id, label: x.title }))} value={null} onChange={(itemId) => onAssign(itemId)} accessibilityLabel={pickLabel} />
            {candidates.length > 6 && <Input value={query} onChangeText={setQuery} placeholder="Search" accessibilityLabel={`Search ${label}`} />}
          </View>
        ) : (
          !linked.length && <Text className="text-xs text-muted-foreground">Nothing to assign yet.</Text>
        )}
      </View>
    </PropertyRow>
  );
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const AssignedItemRow = memoRow(AssignedItemRowView);

/**
 * One assigned item as its own row (Cars: each care job, as the mock): its
 * name and value, tap to open it, and Take it off.
 */
function AssignedItemRowView({
  sectionId,
  hue,
  Icon,
  item,
  onOpen,
  onRemove,
}: {
  sectionId: string;
  hue?: SectionHue;
  Icon: LeadingTileIcon;
  item: AssignableItem;
  onOpen: (item: AssignableItem) => void;
  onRemove: (item: AssignableItem) => void;
}) {
  return (
    <PropertyRow id={`item-${item.id}`} leading={<LeadingTile sectionId={sectionId} hue={hue} Icon={Icon} size="sm" />} label={item.title} value={item.value ?? 'No date'} valueSet={item.value != null}>
      <ItemActions onOpen={() => onOpen(item)} onRemove={() => onRemove(item)} />
    </PropertyRow>
  );
}

/** Open and Take it off, under an assigned item's row (each care job, the car's Service fact). */
export function ItemActions({ onOpen, onRemove }: { onOpen: () => void; onRemove: () => void }) {
  return (
    <View className="min-h-9 flex-row items-center gap-3">
      <Pressable accessibilityRole="button" accessibilityLabel="Open" onPress={onOpen} hitSlop={8}>
        <Text className="text-sm font-medium text-foreground">Open</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Take it off"
        onPress={() => {
          haptics.remove();
          onRemove();
        }}
        hitSlop={8}
        className="ml-auto"
      >
        <Text className="text-sm text-muted-foreground">Take it off</Text>
      </Pressable>
    </View>
  );
}
