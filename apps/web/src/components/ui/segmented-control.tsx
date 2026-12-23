"use client";

// FLUX-182: a themed segmented control used across the item modals for small
// exclusive choices — grocery status (Need / Have / Got), cost cadence, the
// recurrence unit pill (day / week / month), etc. Replaces the old bespoke
// `flex rounded border` toggle rows that hardcoded slate-* colours.

import * as React from "react";
import { cn } from "@/lib/utils";
import type { SegmentOption } from "@homeup/core";

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Let segments wrap to a second line (for many options, e.g. cadence). */
  wrap?: boolean;
  /** Size the control and its segments to their words instead of filling the row (as on the phone). */
  fitContent?: boolean;
  size?: "sm" | "md";
  /** `accent` tints the chosen segment coral (Hearth: --primary marks what
   * is interactive and on), for a filter that should read at a glance. */
  tone?: "neutral" | "accent";
  ariaLabel?: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  wrap = false,
  fitContent = false,
  size = "md",
  tone = "neutral",
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      data-slot="segmented"
      aria-label={ariaLabel}
      className={cn(
        "flex gap-1 rounded-lg border border-border bg-muted/40 p-1",
        wrap ? "flex-wrap" : "",
        fitContent && "w-fit whitespace-nowrap",
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.ariaLabel}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors",
              wrap || fitContent ? "flex-none" : "flex-1",
              size === "sm" ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm",
              active
                ? tone === "accent"
                  ? "bg-primary/15 text-primary ring-1 ring-primary/40"
                  : "bg-background text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {opt.icon && opt.label ? <span data-seg-icon className="contents">{opt.icon}</span> : opt.icon}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
