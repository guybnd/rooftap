'use client';

// FLUX-207: shared "Snooze" menu for a suggest-re-add row — used identically
// by the /groceries list section and the Home hub card (artifact annotation:
// snoozing should be available from both surfaces).

import { useState } from 'react';
import { Clock } from "@/components/ui/icons";
import { PopMenu, MenuItem, MenuLabel } from '../setup/pop-menu';
import { addDaysISO, snoozeUntilISO, todayISO, toISODate } from '@homeup/core';
import { MonthDatePicker } from '@/components/month-date-picker';

export function SnoozeMenu({ onSnooze }: { onSnooze: (untilISO: string) => void }) {
  // The date dialog lives outside the menu: picking "Pick a date" shuts the
  // menu, and the dialog must outlive it (HOUP-728).
  const [dateOpen, setDateOpen] = useState(false);

  return (
    <>
      <PopMenu
        trigger={
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> Snooze
          </span>
        }
        triggerClassName="rounded-lg border border-border bg-muted px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted/70 transition-colors"
        align="right"
        width="w-60"
      >
        {(close) => (
          <>
            <MenuLabel>Still have it? Snooze</MenuLabel>
            <MenuItem onClick={() => { onSnooze(snoozeUntilISO('1d')); close(); }}>1 day</MenuItem>
            <MenuItem onClick={() => { onSnooze(snoozeUntilISO('1w')); close(); }}>1 week</MenuItem>
            <MenuItem onClick={() => { onSnooze(snoozeUntilISO('1m')); close(); }}>1 month</MenuItem>
            <MenuItem onClick={() => { close(); setDateOpen(true); }}>Pick a date</MenuItem>
          </>
        )}
      </PopMenu>
      {/* Portal clicks still bubble up the React tree: keep them off the row. */}
      <span className="contents" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <MonthDatePicker
        open={dateOpen}
        initialDate={new Date(`${addDaysISO(todayISO(), 1)}T12:00:00`)}
        onClose={() => setDateOpen(false)}
        onSelect={(date) => {
          onSnooze(snoozeUntilISO(toISODate(date)));
          setDateOpen(false);
        }}
        title="Snooze until"
        min={addDaysISO(todayISO(), 1)}
      />
      </span>
    </>
  );
}
