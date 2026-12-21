'use client';

// "Re-add suggestions": items that are probably running low (have-it past
// shelf life) as compact chips carrying the essential star and how many days
// overdue. Only a handful show; "+N more" reveals the rest. Tapping a chip
// adds it back (the caller shows the Undo pill). Holding (with the shared
// hold fill and haptic) or right-clicking a chip opens Snooze / Stop
// suggesting; Full review (next to Show more) expands the full rows (emoji, days, Add / Snooze / X).
// A tapped chip pops out before the item is added (Hearth §8 "Pop out, pop
// in", `.chip-pop-out`), and the caller pops its row into the list.
// `variant="group"` is the Groceries page's "Running low" group: a header
// row in the aisle-header grammar (Hearth §6 Group header: micro label +
// count, text verbs on the right) with the chips wrapping under it. The Home
// widget keeps the default look.
// Mirrors apps/mobile/src/features/groceries/re-add-suggestions.tsx.

import { useEffect, useRef, useState } from 'react';
import { Plus, Star } from "@/components/ui/icons";
import {
  RE_ADD_CHIP_CAP,
  POP_OUT_MS,
  GROCERY_DISMISS_ACTIONS,
  GROCERY_DISMISS_LABELS,
  snoozeUntilISO,
  type GroceryDismissAction,
  type SuggestReAddItem,
} from '@homeup/core';
import { dialog, popKeywordIcon } from '@homeup/core';
import { cn } from '@/lib/utils';
import { KeywordMark } from '@/components/pop/keyword-glyph';
import { PopMenu, MenuDivider, MenuItem, MenuLabel } from '../setup/pop-menu';
import { HOLD_FILL_DELAY_MS, useLongPress } from '@/hooks/use-long-press';
import { HoldFillOverlay } from '@/components/ui/hold-fill-overlay';
import { tick } from '@/lib/haptics';
import { SuggestReAddSection } from './suggest-re-add-section';
import { prefersStillMotion } from "@/lib/still-motion";

const CHIP_CLASS =
  'relative inline-flex min-h-[36px] items-center gap-1 overflow-hidden rounded-full border border-border bg-muted px-3 py-1.5 text-sm text-foreground hover:bg-accent transition-colors';

const FOOTER_BUTTON_CLASS =
  'min-h-[36px] rounded-lg px-2 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 transition-colors';

interface ReAddSuggestionsProps {
  runningLow: SuggestReAddItem[];
  onAdd: (item: SuggestReAddItem) => void;
  onAddAll: () => void;
  onSnooze: (item: SuggestReAddItem, untilISO: string) => void;
  /** The remembered X choice; null = offer both Not now and Archive. */
  dismissAction: GroceryDismissAction | null;
  onDismiss: (item: SuggestReAddItem, action: GroceryDismissAction) => void;
  /** Chips shown before "Show N more"; the Home card passes a smaller cap. */
  cap?: number;
  /** "group": the Groceries list's "Running low" group header. Default: the
   *  standalone block the Home card uses. */
  variant?: 'default' | 'group';
}

// M2: the group header's text verbs whisper visually but keep a 44px hit.
const GROUP_VERB_CLASS =
  'min-h-[44px] rounded-lg px-2 text-xs font-medium text-primary hover:bg-primary/10 transition-colors';

export function ReAddSuggestions({ runningLow, onAdd, onAddAll, onSnooze, dismissAction, onDismiss, cap = RE_ADD_CHIP_CAP, variant = 'default' }: ReAddSuggestionsProps) {
  const [reviewing, setReviewing] = useState(false);
  const [showAllLow, setShowAllLow] = useState(false);
  useEffect(() => {
    if (runningLow.length === 0) setReviewing(false);
    if (runningLow.length <= cap) setShowAllLow(false);
  }, [runningLow.length, cap]);

  if (runningLow.length === 0) return null;

  const hiddenLow = showAllLow ? 0 : Math.max(0, runningLow.length - cap);
  const visibleLow = hiddenLow > 0 ? runningLow.slice(0, cap) : runningLow;

  // A bulk add gets a confirm on top of the Undo pill (Guy, 2026-10-18).
  const confirmAddAll = async () => {
    const confirmed = await dialog.confirm({
      title: `Add all ${runningLow.length} suggestions?`,
      message: 'They move back to Needed on your list.',
      confirmLabel: 'Add all',
    });
    if (confirmed) onAddAll();
  };

  const body = reviewing ? (
    <SuggestReAddSection
      bare
      items={runningLow}
      onAdd={onAdd}
      onSnooze={onSnooze}
      dismissAction={dismissAction}
      onDismiss={onDismiss}
    />
  ) : (
    <div className="flex flex-wrap gap-2">
      {visibleLow.map((item) => (
        <RunningLowChip
          key={item.id}
          item={item}
          onAdd={() => onAdd(item)}
          onSnooze={(untilISO) => onSnooze(item, untilISO)}
          dismissAction={dismissAction}
          onDismiss={(action) => onDismiss(item, action)}
          tall={variant === 'group'}
        />
      ))}
      {variant === 'group' && runningLow.length > cap && (
        <button onClick={() => setShowAllLow((v) => !v)} className={GROUP_VERB_CLASS}>
          {hiddenLow > 0 ? `Show ${hiddenLow} more` : 'Show fewer'}
        </button>
      )}
    </div>
  );

  if (variant === 'group') {
    return (
      <section aria-label="Might be running low" className="space-y-1.5">
        {/* Same row as an aisle header (Hearth §6 Group header); no card
            around the chips, they sit on the ground like an aisle's list (H4). */}
        <div className="flex items-center gap-2 px-1">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Might be running low
          </span>
          <span className="text-xs tabular-nums text-muted-foreground/70">{runningLow.length}</span>
          <div className="-my-2 ml-auto flex items-center">
            {runningLow.length >= 2 && (
              <button onClick={confirmAddAll} data-ghost="" className={GROUP_VERB_CLASS}>
                Add all
              </button>
            )}
            <button onClick={() => setReviewing((v) => !v)} aria-expanded={reviewing} data-ghost="" className={GROUP_VERB_CLASS}>
              {reviewing ? 'Done' : 'Review'}
            </button>
          </div>
        </div>
        {body}
      </section>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex min-h-[36px] items-center gap-2 px-1">
        <p className="flex-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
          Re-add suggestions <span className="tabular-nums">{runningLow.length}</span>
        </p>
        {runningLow.length >= 2 && (
          <button
            onClick={confirmAddAll}
            data-ghost=""
            className="min-h-[36px] rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 transition-colors"
          >
            Add all {runningLow.length}
          </button>
        )}
      </div>

      {body}

      {/* Footer: more chips, or the full rows with every control. */}
      <div className="flex flex-wrap gap-2 px-1">
        {!reviewing && runningLow.length > cap && (
          <button onClick={() => setShowAllLow((v) => !v)} className={FOOTER_BUTTON_CLASS}>
            {hiddenLow > 0 ? `Show ${hiddenLow} more` : 'Show fewer'}
          </button>
        )}
        <button onClick={() => setReviewing((v) => !v)} aria-expanded={reviewing} className={FOOTER_BUTTON_CLASS}>
          {reviewing ? 'Compact view' : 'Full review'}
        </button>
      </div>
    </div>
  );
}

/** Tap adds; hold (touch, with the hold fill) or right-click opens Snooze / Stop suggesting. */
function RunningLowChip({
  item,
  onAdd,
  onSnooze,
  dismissAction,
  onDismiss,
  tall,
}: {
  item: SuggestReAddItem;
  onAdd: () => void;
  onSnooze: (untilISO: string) => void;
  dismissAction: GroceryDismissAction | null;
  onDismiss: (action: GroceryDismissAction) => void;
  /** M2: the Groceries group's chips take the full 44px target. */
  tall?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const popOutThenAdd = () => {
    if (leaving) return;
    setLeaving(true);
    tick();
    const reduced = prefersStillMotion();
    timer.current = setTimeout(onAdd, reduced ? 0 : POP_OUT_MS);
  };
  const { handlers, consumeClick, progress } = useLongPress(() => setMenuOpen(true), true, {
    trackProgress: true,
    fillDelayMs: HOLD_FILL_DELAY_MS,
  });
  const dismissChoices = dismissAction ? [dismissAction] : GROCERY_DISMISS_ACTIONS;

  return (
    <PopMenu
      open={menuOpen}
      onOpenChange={setMenuOpen}
      mobileSheet
      align="left"
      width="w-60"
      triggerLabel={`Need ${item.name} again, ${item.daysOverdue} days past shelf life. Hold for more.`}
      triggerClassName={`${tall ? CHIP_CLASS.replace('min-h-[36px]', 'min-h-[44px]') : CHIP_CLASS}${leaving ? ' chip-pop-out' : ''}`}
      onTriggerClick={() => {
        if (consumeClick()) return;
        popOutThenAdd();
      }}
      triggerProps={{
        onPointerDown: (e) => {
          if (e.pointerType !== 'mouse') handlers.onPointerDown(e);
        },
        onMouseDown: (e) => e.preventDefault(),
        onContextMenu: (e) => {
          e.preventDefault();
          setMenuOpen(true);
        },
      }}
      trigger={
        <>
          <HoldFillOverlay progress={progress} />
          <span className="relative z-10 inline-flex items-center gap-1">
            {item.is_essential ? (
              <Star className={cn("h-3 w-3 fill-warning text-warning", popKeywordIcon(item.name) && "lucide-glyph")} />
            ) : (
              <Plus className={cn("h-3 w-3 text-primary", popKeywordIcon(item.name) && "lucide-glyph")} />
            )}
            {/* Pop: the item's keyword picture (eggs, butter, bread) stands in for the glyph. */}
            <KeywordMark text={item.name} className="size-4" />
            {item.name}
            <span className="font-mono text-[11.5px] tabular-nums text-muted-foreground">{item.daysOverdue}d</span>
          </span>
        </>
      }
    >
      {(close) => (
        <>
          <MenuLabel>{item.name}, {item.daysOverdue}d past shelf life</MenuLabel>
          <MenuItem onClick={() => { onSnooze(snoozeUntilISO('1d')); close(); }}>Snooze until tomorrow</MenuItem>
          <MenuItem onClick={() => { onSnooze(snoozeUntilISO('1w')); close(); }}>Snooze a week</MenuItem>
          <MenuItem onClick={() => { onSnooze(snoozeUntilISO('1m')); close(); }}>Snooze a month</MenuItem>
          <MenuDivider />
          {dismissChoices.map((action) => (
            <MenuItem key={action} onClick={() => { onDismiss(action); close(); }}>
              {dismissAction ? 'Stop suggesting' : GROCERY_DISMISS_LABELS[action].title}
            </MenuItem>
          ))}
        </>
      )}
    </PopMenu>
  );
}
