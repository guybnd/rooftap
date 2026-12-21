"use client";

// The one date picker on the web (HOUP-727, epic HOUP-722): Guy's pick A
// "sticker calendar with quick chips" from the picker pick page, with his
// chips Today, Tomorrow, Next week and Next month. The mock's own calendar
// (mocks.js `dateA`), sizes from core picker-look.ts, the theme's look from
// lib/picker-css.ts on the data-slot parts. Phone twin:
// packages/ui/src/components/date-picker.tsx. MonthDatePicker shows this in
// a dialog.
//
// Filled in where the design said nothing: a "No date" chip for a field that
// may be empty, and a click on the month name to jump months and years.
// The value is "YYYY-MM-DD", or '' for no date.
import * as React from "react";
import { ChevronLeft, ChevronRight } from "@/components/ui/icons";
import {
  DATE_CHIPS,
  PICKER_CALENDAR,
  PICKER_MONTHS,
  calendarCanStep,
  clampCalendarView,
  calendarDayAllowed,
  calendarMonth,
  calendarMonthAllowed,
  calendarMonthOf,
  calendarNavLabel,
  calendarNextMode,
  calendarStep,
  calendarTitle,
  calendarTitleHint,
  calendarYears,
  dateChipValue,
  pickerDayLabel,
  type CalendarMode,
  todayISO,
} from "@homeup/core";
import { PickerChips } from "@/components/time-picker";
import { tick } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const C = PICKER_CALENDAR;

export interface DatePickerProps {
  /** "YYYY-MM-DD", or '' for no date (the calendar opens on this month). */
  value: string;
  onChange: (value: string) => void;
  /** The field's name, shown left of the picked day in words. */
  label?: string;
  /** The first and last day that may be picked ("YYYY-MM-DD"). */
  min?: string | null;
  max?: string | null;
  /** Year bounds, for callers that think in years. */
  minYear?: number;
  maxYear?: number;
  /** The field may be empty: a "No date" chip clears it, and this reads in place of a day. */
  emptyLabel?: string;
  /** Leave out the quick chips. Shown by default. */
  chips?: boolean;
  /** Marks days that have something on them with a small dot. */
  hasItems?: (iso: string) => boolean;
  className?: string;
}

export function DatePicker({ value, onChange, label, min, max, minYear, maxYear, emptyLabel, chips = true, hasItems, className }: DatePickerProps) {
  const today = todayISO();
  const lo = min ?? (minYear ? `${minYear}-01-01` : null);
  const hi = max ?? (maxYear ? `${maxYear}-12-31` : null);
  const [view, setView] = React.useState(() => calendarMonthOf(value, today));
  // The month and year pages light the picked day's month and year, not the one in view.
  const picked = /^\d{4}-\d{2}/.test(value) ? calendarMonthOf(value, today) : null;
  const [mode, setMode] = React.useState<CalendarMode>("days");
  const [popped, setPopped] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (value) setView(calendarMonthOf(value, today));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const pick = (iso: string) => {
    tick();
    setPopped(iso);
    onChange(iso);
  };
  // The picked day pops to 1.12 for one frame, then springs back (mocks.js `pop`).
  React.useEffect(() => {
    if (!popped) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setPopped(null));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [popped]);

  const readout = value ? pickerDayLabel(value, today) : (emptyLabel ?? "");
  const chipList = chips
    ? DATE_CHIPS.map((c) => ({ key: c.id, label: c.label, iso: dateChipValue(c.id, today) })).filter((c) => calendarDayAllowed(c.iso, lo, hi))
    : [];
  const options = chipList.map((c) => ({ key: c.iso, label: c.label, on: c.iso === value }));
  if (emptyLabel !== undefined) options.push({ key: "", label: emptyLabel || "No date", on: !value });

  return (
    <div className={className}>
      {label || readout ? (
        <div className="mx-0.5 mb-3 flex items-center justify-between gap-2.5">
          {label ? <span className="text-[15px] font-semibold">{label}</span> : <span />}
          <span data-slot="picker-mute" className="text-muted-foreground" style={{ fontSize: C.readoutSize }}>
            {readout}
          </span>
        </div>
      ) : null}
      {options.length > 0 ? (
        <PickerChips
          label="Quick dates"
          options={options}
          onPick={(iso) => {
            setPopped(iso || null);
            onChange(iso);
          }}
        />
      ) : null}
      <div className="mx-0.5 mb-2.5 flex items-center justify-between">
        <NavButton dir="prev" label={calendarNavLabel(mode, -1)} disabled={!calendarCanStep(view, mode, -1, lo, hi)} onClick={() => setView((v) => calendarStep(v, mode, -1, lo, hi))} />
        <button
          type="button"
          data-slot="picker-num"
          onClick={() => setMode(calendarNextMode)}
          className="font-semibold text-foreground"
          style={{ fontSize: C.monthSize }}
          aria-label={`${calendarTitle(view, mode)}, ${calendarTitleHint(mode)}`}
        >
          {calendarTitle(view, mode)}
        </button>
        <NavButton dir="next" label={calendarNavLabel(mode, 1)} disabled={!calendarCanStep(view, mode, 1, lo, hi)} onClick={() => setView((v) => calendarStep(v, mode, 1, lo, hi))} />
      </div>
      {mode !== "days" ? (
        <div className="grid grid-cols-3" style={{ gap: C.gap * 2 }} role="radiogroup" aria-label={mode === "months" ? "Months" : "Years"}>
          {(mode === "months"
            ? PICKER_MONTHS.map((m, i) => ({ key: i, label: m.slice(0, 3), a11y: `${m} ${view.year}`, on: picked?.year === view.year && picked.month === i, allowed: calendarMonthAllowed(view.year, i, lo, hi) }))
            : calendarYears(view, lo, hi).map((y) => ({ key: y.year, label: String(y.year), a11y: String(y.year), on: picked?.year === y.year, allowed: y.allowed }))
          ).map((it) => (
            <button
              key={it.key}
              type="button"
              role="radio"
              aria-checked={it.on}
              aria-label={it.a11y}
              disabled={!it.allowed}
              data-slot="picker-chip"
              onClick={() => {
                tick();
                if (mode === "months") {
                  setView({ year: view.year, month: it.key });
                  setMode("days");
                } else {
                  setView((v) => clampCalendarView({ year: it.key, month: v.month }, lo, hi));
                  setMode("months");
                }
              }}
              className={cn("rounded-full border px-3 py-1.5 text-[13.5px] font-semibold disabled:cursor-default", it.on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}
              style={{ opacity: it.allowed ? 1 : C.pastOpacity }}
            >
              {it.label}
            </button>
          ))}
        </div>
      ) : (
        <div role="group" aria-label={calendarTitle(view, mode)} className="grid grid-cols-7" style={{ gap: C.gap }}>
          {C.weekdays.map((w, i) => (
            <div key={i} data-slot="picker-mute" className="pb-0.5 text-center font-semibold text-muted-foreground" style={{ fontSize: C.weekdaySize }}>
              {w}
            </div>
          ))}
          {calendarMonth(view.year, view.month).map((iso, i) =>
            iso ? (
              <button
                key={iso}
                type="button"
                data-slot="picker-day"
                data-picked={iso === value ? "" : undefined}
                data-today={iso === today ? "" : undefined}
                disabled={!calendarDayAllowed(iso, lo, hi)}
                aria-pressed={iso === value}
                aria-label={pickerDayLabel(iso, today)}
                onClick={() => pick(iso)}
                className={cn(
                  "relative flex aspect-square items-center justify-center border border-transparent font-semibold tabular-nums transition-transform duration-150 disabled:cursor-default",
                  iso === value ? "border-primary bg-primary text-primary-foreground" : "text-foreground",
                  iso === today && iso !== value && "border-primary",
                )}
                style={{
                  borderRadius: C.cellRadius,
                  fontSize: C.daySize,
                  opacity: calendarDayAllowed(iso, lo, hi) ? 1 : C.pastOpacity,
                  transform: popped === iso ? `scale(${C.popScale})` : undefined,
                }}
              >
                {Number(iso.slice(8, 10))}
                {hasItems?.(iso) ? <span className="absolute bottom-1 h-1 w-1 rounded-full bg-current" /> : null}
              </button>
            ) : (
              <span key={`b${i}`} />
            ),
          )}
        </div>
      )}
    </div>
  );
}

function NavButton({ dir, label, disabled, onClick }: { dir: "prev" | "next"; label: string; disabled: boolean; onClick: () => void }) {
  const Icon = dir === "prev" ? ChevronLeft : ChevronRight;
  const N = C.nav;
  return (
    <button
      type="button"
      data-slot="picker-chip"
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        tick();
        onClick();
      }}
      className="flex items-center justify-center border border-border bg-card text-foreground disabled:cursor-default"
      style={{ width: N.width, height: N.height, borderRadius: N.radius, opacity: disabled ? C.pastOpacity : 1 }}
    >
      <Icon size={N.icon} strokeWidth={N.stroke} />
    </button>
  );
}
