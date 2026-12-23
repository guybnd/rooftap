"use client";

// The "Pick a date" dialog (the calendar's jump, a to-do's due date): the one
// DatePicker (HOUP-727, the sticker calendar Guy picked) in a Dialog. Its
// Today chip replaces the old "Jump to today" link. Phone twin:
// packages/ui/src/components/month-date-picker.tsx.
import * as React from "react";
import { toISODate, calendarDateOf } from "@homeup/core";
import { DatePicker } from "@/components/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface MonthDatePickerProps {
  open: boolean;
  initialDate: Date;
  onClose: () => void;
  onSelect: (date: Date) => void;
  /** Kept for callers: the Today chip does this now. */
  onToday?: () => void;
  /** The dialog's heading. Default "Pick a date". */
  title?: string;
  /** The first day that may be picked ("YYYY-MM-DD"), such as today for a snooze. */
  min?: string;
  /** Show no day as picked (a field with no date yet). */
  empty?: boolean;
  /** Adds a chip that clears the date; picking it calls onClear. */
  emptyLabel?: string;
  onClear?: () => void;
}

export function MonthDatePicker({ open, initialDate, onClose, onSelect, title = "Pick a date", min, empty, emptyLabel, onClear }: MonthDatePickerProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DatePicker
          value={empty ? "" : toISODate(initialDate)}
          onChange={(iso) => (iso ? onSelect(calendarDateOf(iso)) : onClear?.())}
          min={min}
          emptyLabel={onClear ? emptyLabel : undefined}
        />
      </DialogContent>
    </Dialog>
  );
}

interface DateButtonProps {
  /** "YYYY-MM-DD", or '' for no date (the calendar opens on today). */
  value: string;
  onChange: (iso: string) => void;
  /** The dialog's heading. Default "Pick a date". */
  title?: string;
  min?: string;
  className?: string;
  ariaLabel?: string;
  /** Adds a chip that clears the date: onChange gets ''. */
  emptyLabel?: string;
  children: React.ReactNode;
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/**
 * A small trigger (a chip, a row's date, a menu item) that opens the
 * "Pick a date" dialog (HOUP-728). Every compact date control on the web uses
 * it in place of a native date input.
 */
export function DateButton({ value, onChange, title, min, className, ariaLabel, emptyLabel, children }: DateButtonProps) {
  const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel}
        className={className}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {children}
      </button>
      {/* The dialog sits in a portal, but React still bubbles its clicks up
          this tree: stop them here so a row's tap or hold never sees them. */}
      <span className="contents" onClick={stop} onPointerDown={stop} onKeyDown={stop} onContextMenu={stop}>
      <MonthDatePicker
        open={open}
        initialDate={hasDate ? calendarDateOf(value) : new Date()}
        empty={!hasDate}
        onClose={() => setOpen(false)}
        onSelect={(date) => {
          onChange(toISODate(date));
          setOpen(false);
        }}
        title={title}
        min={min}
        emptyLabel={emptyLabel}
        onClear={
          emptyLabel !== undefined
            ? () => {
                onChange("");
                setOpen(false);
              }
            : undefined
        }
      />
      </span>
    </>
  );
}
