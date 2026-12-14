// The page of one thing the household owns: a place (HOUP-836) or a car
// (HOUP-873). One component draws what both pages share, in the mocks'
// order: the band (its tile, name, section and Edit), the Hero with its line,
// then the page's own parts, and "Assigned to this ..." with "+ Assign" and
// its rows. Each page passes only its own values and rows.
// Web twin: apps/web/src/components/assets/asset-sheet.tsx.
import * as React from "react";
import { Pressable, View } from "react-native";
import { assignablePickerChoices } from "@homeup/core";
import {
  BottomSheet,
  BottomSheetScrollView,
  Button,
  ChoiceChips,
  Input,
  LeadingTile,
  PropertyGroup,
  Text,
  type LeadingTileIcon,
} from "@homeup/ui";

export function AssetSheet({
  open,
  onOpenChange,
  sectionId,
  Icon,
  name,
  section,
  onEdit,
  hero,
  heroLine,
  heroSize = 40,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sectionId: string;
  Icon: LeadingTileIcon;
  name: string;
  /** The band's second line: "Places", "Cars". */
  section: string;
  onEdit: () => void;
  hero: string;
  heroLine: string;
  /** The Hero's size: 40 for a place, 30 for a car (each mock's own). */
  heroSize?: number;
  children: React.ReactNode;
}) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="pb-4">
      {/* The band: which thing, and Edit. */}
      <View className="flex-row items-center gap-3 border-b border-border bg-muted/50 px-4 pb-2 pt-1">
        <LeadingTile sectionId={sectionId} Icon={Icon} size="md" />
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            className="text-sm font-semibold text-foreground"
          >
            {name}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            {section}
          </Text>
        </View>
        <Button
          variant="ghost"
          size="sm"
          onPress={onEdit}
          accessibilityLabel={`Edit ${name}`}
        >
          <Text className="text-sm font-medium text-foreground">Edit</Text>
        </Button>
      </View>
      <BottomSheetScrollView
        contentContainerClassName="gap-4 px-4 pb-6 pt-3"
        keyboardShouldPersistTaps="handled"
      >
        <View className="px-1">
          <Text
            className="font-heading text-foreground"
            style={{
              fontSize: heroSize,
              lineHeight: Math.round(heroSize * 1.1),
              fontVariant: ["tabular-nums"],
            }}
          >
            {hero}
          </Text>
          <Text className="mt-1 text-muted-foreground" style={{ fontSize: 13 }}>
            {heroLine}
          </Text>
        </View>
        {children}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

/**
 * "Assigned to this place / car", its "+ Assign" chips (a sheet can't open
 * another sheet) with a search past six, and its rows.
 */
export function AssignedSection({
  noun,
  options,
  onPick,
  children,
}: {
  /** "place", "car". */
  noun: string;
  /** From core's assignOptions: value "kind:id", primary title, group label. */
  options: readonly {
    value: string;
    primary: string;
    group: { label: string };
  }[];
  onPick: (key: string) => void;
  children: React.ReactNode;
}) {
  const [assigning, setAssigning] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const choices = assignablePickerChoices(
    options.map((o) => ({
      id: o.value,
      title: o.primary,
      value: o.group.label,
      href: "",
    })),
    query,
  );
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between px-1 pt-1">
        <Text className="font-heading text-foreground" style={{ fontSize: 13 }}>
          Assigned to this {noun}
        </Text>
        {options.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setAssigning((a) => !a)}
            hitSlop={8}
          >
            <Text
              className="font-semibold text-foreground underline"
              style={{ fontSize: 12.5 }}
            >
              + Assign
            </Text>
          </Pressable>
        )}
      </View>
      {assigning && (
        <View className="gap-2 rounded-xl border border-dashed border-border p-2">
          <ChoiceChips
            options={choices.map((c) => ({
              value: c.id,
              label: `${c.title} · ${c.value}`,
            }))}
            value={null}
            onChange={(key) => {
              onPick(key);
              setAssigning(false);
              setQuery("");
            }}
            accessibilityLabel={`Assign to this ${noun}`}
          />
          {options.length > 6 && (
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder="Search"
              accessibilityLabel="Search what to assign"
            />
          )}
        </View>
      )}
      <PropertyGroup>{children}</PropertyGroup>
    </View>
  );
}
