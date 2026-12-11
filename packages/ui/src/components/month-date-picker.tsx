// The "Pick a date" sheet (snooze, the calendar's jump, a to-do's due date):
// the one DatePicker (HOUP-727, the sticker calendar Guy picked) in a
// BottomSheet. Its Today chip replaces the old "Jump to today" link.
import * as React from 'react';
import { View } from 'react-native';
import { toISODate } from '@homeup/core';
import { BottomSheet, withSheetPresence } from './bottom-sheet';
import { DatePicker } from './date-picker';

export interface MonthDatePickerProps {
  open: boolean;
  initialDate: Date;
  onClose: () => void;
  onSelect: (date: Date) => void;
  /** Kept for callers: the Today chip does this now. */
  onToday?: () => void;
  /** Marks days that have something on them with a small dot. */
  hasItems?: (date: Date) => boolean;
  /** The sheet's heading. Default "Pick a date". */
  title?: string;
  /** The first day that may be picked ("YYYY-MM-DD"), such as today for a snooze. */
  min?: string;
}

function dateOf(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function MonthDatePickerSheet({ open, initialDate, onClose, onSelect, hasItems, title = 'Pick a date', min }: MonthDatePickerProps) {
  const value = toISODate(initialDate);
  const marks = React.useMemo(() => (hasItems ? (iso: string) => hasItems(dateOf(iso)) : undefined), [hasItems]);
  return (
    <BottomSheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <View className="gap-3 px-4 pb-4 pt-1">
        {/* The mock's row: the sheet's name on the left, the picked day in words on the right. */}
        <DatePicker label={title} value={value} onChange={(iso) => iso && onSelect(dateOf(iso))} min={min} hasItems={marks} />
      </View>
    </BottomSheet>
  );
}

/** Renders nothing while closed (ui SheetPresence), so its owner's renders skip it. */
export const MonthDatePicker = withSheetPresence(MonthDatePickerSheet);
