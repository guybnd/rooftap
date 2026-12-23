"use client";

import { DatePicker } from "@/components/date-picker";
import { TimePicker } from "@/components/time-picker";
import { formatDate, formatTime, type ViewingForm } from "@homeup/core";

/** The day and time of a viewing, with both spelled out under them. For every dialog that books or edits one. */
export function ViewingWhen({ form, label }: { form: Pick<ViewingForm, "date" | "setDate" | "time" | "setTime" | "when">; label: string }) {
  return (
    <div className="grid gap-2">
      <label className="text-sm font-medium">{label}</label>
      <DatePicker className="w-full" value={form.date} onChange={form.setDate} />
      <TimePicker value={form.time} onChange={form.setTime} />
      <div className="text-center text-xs text-muted-foreground">
        {formatDate(form.when, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} at {formatTime(form.when)}
      </div>
    </div>
  );
}
