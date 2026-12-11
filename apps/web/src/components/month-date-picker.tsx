"use client";

// The "Pick a date" dialog (the calendar's jump, a to-do's due date): the one
// DatePicker (HOUP-727, the sticker calendar Guy picked) in a Dialog. Its
// Today chip replaces the old "Jump to today" link. Phone twin:
// packages/ui/src/components/month-date-picker.tsx.
import { toISODate } from "@homeup/core";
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
}

function dateOf(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function MonthDatePicker({ open, initialDate, onClose, onSelect, title = "Pick a date", min }: MonthDatePickerProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DatePicker value={toISODate(initialDate)} onChange={(iso) => iso && onSelect(dateOf(iso))} min={min} />
      </DialogContent>
    </Dialog>
  );
}
