// Hearth v2 (heading menu): the feed's title line, native twin of the
// FeedHeading in apps/web/src/app/home/today-hero.tsx. The title is the
// range picker ("Upcoming 7", opening a sheet of ranges with their counts)
// and the type, "Mine" and "Private" filters sit behind one filter button that
// wears a coral dot while any is on.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, Lock, SlidersHorizontal, UserRound, type IconComponent } from '@homeup/ui/src/icons';
import {
  BottomSheet,
  ListGroup,
  PopPressable,
  SheetChoiceRow,
  SheetIconChip,
  SheetLabel,
  Text,
  haptics,
  popSticker,
  usePopInk,
  usePopPage,
  useThemeMaterial,
} from '@homeup/ui';
import { HERO_RANGES, HERO_RANGE_LABEL, type HeroRange, type HeroTypeFilter } from '@homeup/core';

export function FeedHeading({ title, trailing }: { title: React.ReactNode; trailing?: React.ReactNode }) {
  return (
    <View className="min-h-[44px] flex-row items-center justify-between gap-3 px-1">
      <View className="min-w-0 shrink flex-row items-center">{title}</View>
      {trailing}
    </View>
  );
}

export function FeedHeadingTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text numberOfLines={1} accessibilityRole="header" className="min-w-0 shrink font-heading text-[22px] font-semibold leading-7 text-foreground">
      {children}
    </Text>
  );
}

export interface FeedTypeOption {
  value: HeroTypeFilter;
  label: string;
  Icon: IconComponent;
}

const tabular = { fontVariant: ['tabular-nums' as const] };

/** The section colour each feed type's chip wears in the filter sheet. */
const TYPE_SECTION: Record<HeroTypeFilter, string> = { all: 'home', task: 'household', reminder: 'household', event: 'calendar', calendar: 'calendar', appointment: 'search', module: 'home' };

export function FeedControls({
  range,
  onRangeChange,
  count,
  rangeCounts,
  typeOptions,
  type,
  onTypeChange,
  mineOnly,
  onMineChange,
  privateOnly = false,
  onPrivateChange,
  filtered,
}: {
  range: HeroRange;
  onRangeChange: (range: HeroRange) => void;
  /** Open items in the visible feed. */
  count: number;
  rangeCounts: Record<HeroRange, number>;
  typeOptions: FeedTypeOption[];
  type: HeroTypeFilter;
  onTypeChange: (type: HeroTypeFilter) => void;
  mineOnly: boolean;
  onMineChange: (mineOnly: boolean) => void;
  /** "Private": only Just me to-dos and private events. */
  privateOnly?: boolean;
  onPrivateChange?: (privateOnly: boolean) => void;
  filtered: boolean;
}) {
  const [rangeOpen, setRangeOpen] = React.useState(false);
  const [filterOpen, setFilterOpen] = React.useState(false);
  const material = useThemeMaterial();
  const page = usePopPage();
  const ink = usePopInk();

  return (
    <>
      <FeedHeading
        title={
          <Pressable
            onPress={() => {
              haptics.select();
              setRangeOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${HERO_RANGE_LABEL[range]}, ${count} to do. Change range`}
            hitSlop={6}
            className="min-h-[44px] min-w-0 shrink flex-row items-center gap-2 active:opacity-70"
          >
            <FeedHeadingTitle>{HERO_RANGE_LABEL[range]}</FeedHeadingTitle>
            <Text className="font-mono text-body text-muted-foreground" style={tabular}>
              {count}
            </Text>
            <ChevronDown size={16} className="text-muted-foreground" />
          </Pressable>
        }
        trailing={
          <PopPressable
            onPress={() => {
              haptics.select();
              setFilterOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={filtered ? 'Filters, on' : 'Filters'}
            className="h-11 w-11 items-center justify-center rounded-full bg-card/70 active:bg-card"
            // Pop: a round sticker in the page's button tint, which sinks onto its drop while pressed.
            style={material.pop ? popSticker(page.tints.buttonFill, page.look) : undefined}
          >
            <SlidersHorizontal size={16} className={material.pop ? undefined : 'text-muted-foreground'} color={material.pop ? ink : undefined} />
            {filtered && <View className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full border-2 border-background bg-primary" />}
          </PopPressable>
        }
      />

      <BottomSheet open={rangeOpen} onOpenChange={setRangeOpen} className="pb-4">
        <SheetLabel>Show</SheetLabel>
        <ListGroup className="mx-3 border-0 bg-transparent">
          {HERO_RANGES.map((r) => (
            <SheetChoiceRow
              key={r}
              label={HERO_RANGE_LABEL[r]}
              selected={r === range}
              onPress={() => {
                onRangeChange(r);
                setRangeOpen(false);
              }}
              trailing={
                <Text className={`font-mono text-caption ${r === range ? (material.pop ? 'font-bold' : 'text-primary') : 'text-muted-foreground'}`} style={r === range && material.pop ? [tabular, { color: ink }] : tabular}>
                  {rangeCounts[r]}
                </Text>
              }
            />
          ))}
        </ListGroup>
      </BottomSheet>

      <BottomSheet open={filterOpen} onOpenChange={setFilterOpen} className="pb-4">
        {typeOptions.length > 1 && (
          <>
            <SheetLabel>Type</SheetLabel>
            <ListGroup className="mx-3 border-0 bg-transparent">
              {typeOptions.map((o) => (
                <SheetChoiceRow
                  key={o.value}
                  label={o.label}
                  selected={o.value === type}
                  leading={<SheetIconChip Icon={o.Icon} sectionId={TYPE_SECTION[o.value] ?? 'home'} />}
                  onPress={() => {
                    onTypeChange(o.value);
                    setFilterOpen(false);
                  }}
                />
              ))}
            </ListGroup>
          </>
        )}
        <SheetLabel>People</SheetLabel>
        <ListGroup className="mx-3 border-0 bg-transparent">
          <SheetChoiceRow
            label="Mine"
            selected={mineOnly}
            leading={<SheetIconChip Icon={UserRound} tone="neutral" />}
            onPress={() => {
              onMineChange(!mineOnly);
              setFilterOpen(false);
            }}
          />
          {onPrivateChange && (
            <SheetChoiceRow
              label="Private"
              selected={privateOnly}
              leading={<SheetIconChip Icon={Lock} tone="neutral" />}
              onPress={() => {
                onPrivateChange(!privateOnly);
                setFilterOpen(false);
              }}
            />
          )}
        </ListGroup>
      </BottomSheet>
    </>
  );
}
