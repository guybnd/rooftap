// HOUP-836: one row of "Assigned to this place" (and, with Cars, HOUP-873,
// "Assigned to this car"): what is assigned, tap to open it, take it off,
// and chips to assign one more (a sheet can't open another sheet). Cost lines
// also carry what they are for the place (Rent, Mortgage, Building fees). The
// data and the rules come from core usePlace; this only draws them.
// Web twin: apps/web/src/components/assets/assigned-row.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { X } from 'lucide-react-native';
import { ASSET_LINK_ROLE_LABEL, ASSET_LINK_ROLES, assignablePickerChoices, type AssetLinkRole, type AssignableItem, type SectionHue } from '@homeup/core';
import { ChoiceChips, Input, LeadingTile, PropertyRow, Text, haptics, type LeadingTileIcon } from '@homeup/ui';

const ROLE_CHOICES = [{ value: '' as const, label: 'Other' }, ...ASSET_LINK_ROLES.map((r) => ({ value: r, label: ASSET_LINK_ROLE_LABEL[r] }))];

export function AssignedRow({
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
            {onRole && <ChoiceChips options={ROLE_CHOICES} value={item.role ?? ''} onChange={(r) => onRole(item, r || null)} accessibilityLabel={`What ${item.title} is for`} />}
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
