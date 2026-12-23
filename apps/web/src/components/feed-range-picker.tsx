'use client';

// The feed's title on Home: the range ("Today", "Upcoming 7") with what is
// still to do in it, and a menu of the other ranges with their counts. It
// keeps the minute clock the counts need (an event leaves them once it is
// over), so a tick redraws this title and not the whole feed
// (apps/mobile/src/lib/clock-guard.test.ts).

import { useMemo, type ReactNode } from 'react';
import {
  HERO_RANGES,
  HERO_RANGE_LABEL,
  heroRangeCounts,
  openCount,
  useMinuteClock,
  type HeroItem,
  type HeroRange,
  type HeroTypeFilter,
} from '@homeup/core';
import { MenuItem, PopMenu } from '@/app/setup/pop-menu';
import { ChevronDown } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

interface FeedRangePickerProps {
  range: HeroRange;
  onRangeChange: (range: HeroRange) => void;
  /** The rows the feed shows now, after its filter. */
  visible: HeroItem[];
  /** The feed's rows for any range, before the filter. */
  itemsForRange: (range: HeroRange) => HeroItem[];
  /** The feed's own filter, so each count is what picking that range would show. */
  type: HeroTypeFilter;
  mineOnly: boolean;
  privateOnly: boolean;
  userId: string | null;
}

export function FeedRangePicker({ range, onRangeChange, visible, itemsForRange, type, mineOnly, privateOnly, userId }: FeedRangePickerProps) {
  const now = useMinuteClock();
  const rangeCounts = useMemo(
    () => heroRangeCounts(itemsForRange, { type, mineOnly, privateOnly, userId }, now),
    [itemsForRange, type, mineOnly, privateOnly, userId, now]
  );
  // H6: the heading counts what is still to do in the visible (filtered) set,
  // the same figure its menu shows beside the current range.
  const count = openCount(visible, now);

  return (
    <PopMenu
      align="left"
      width="w-56"
      mobileSheet
      triggerLabel={`${HERO_RANGE_LABEL[range]}, ${count} to do. Change range`}
      triggerClassName="-ml-1 inline-flex min-h-[44px] min-w-0 items-center gap-2 rounded-lg px-1 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      trigger={
        <>
          <FeedHeadingTitle>{HERO_RANGE_LABEL[range]}</FeedHeadingTitle>
          <span className="font-mono text-sm tabular-nums text-muted-foreground">{count}</span>
          <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
        </>
      }
    >
      {(close) =>
        HERO_RANGES.map((r) => (
          <MenuItem
            key={r}
            active={r === range}
            onClick={() => {
              onRangeChange(r);
              close();
            }}
            trailing={
              <span className={cn('font-mono text-xs tabular-nums', r === range ? 'text-primary' : 'text-muted-foreground')}>
                {rangeCounts[r]}
              </span>
            }
          >
            {HERO_RANGE_LABEL[r]}
          </MenuItem>
        ))
      }
    </PopMenu>
  );
}

function FeedHeadingTitle({ children }: { children: ReactNode }) {
  return <h2 className="truncate font-heading text-[22px] font-semibold leading-tight tracking-[-0.01em] text-foreground">{children}</h2>;
}
