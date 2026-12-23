"use client";

// FLUX-182: a themed segmented control used across the item modals for small
// exclusive choices — grocery status (Need / Have / Got), cost cadence, the
// recurrence unit pill (day / week / month), etc. Replaces the old bespoke
// `flex rounded border` toggle rows that hardcoded slate-* colours.

import * as React from "react";
import { cn } from "@/lib/utils";
import { SEGMENT_SIZES, SEGMENT_TONES, type SegmentOption } from "@homeup/core";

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

/**
 * A page's view switch (Setup and Care, All recipes and This week) stands in each view's own head, so a press takes it
 * away with one view and draws it again in the next. The keyboard's place goes with it: the name of the control that
 * left while it held the focus, until the next one with that name takes it over in the same change.
 */
let leftFocused: string | null = null;

function useKeptFocus(name: string | undefined) {
  const group = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = group.current;
    if (name && leftFocused === name) {
      leftFocused = null;
      el?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    }
    return () => {
      if (!name || !el?.contains(document.activeElement)) return;
      leftFocused = name;
      queueMicrotask(() => {
        leftFocused = null;
      });
    };
  }, [name]);
  return group;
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
  const group = useKeptFocus(ariaLabel);
  return (
    <div
      ref={group}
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
              SEGMENT_SIZES[size].box,
              SEGMENT_SIZES[size].text,
              active
                ? [SEGMENT_TONES[tone].box, SEGMENT_TONES[tone].text, "ring-1", tone === "accent" ? "ring-primary/40" : "ring-border"]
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
