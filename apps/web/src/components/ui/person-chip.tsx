"use client";

// Web twin of packages/ui's PersonChip: one person on the head of Home (who is
// on the hook today and how many things they have), or the unassigned count.
// Graphite (core themeKit head "number", mock phone.css .chip) raises each one
// as a pill; the other themes keep the plain line.
import type { ReactNode } from "react";
import { GRAPHITE_HEAD, POP_SKY_BAND, themeKit } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

export function PersonChip({
  avatar,
  label,
  count,
  unassigned,
  avatarPx,
}: {
  /** Draws the avatar at the size the theme asks for; leave it out for the unassigned chip. */
  avatar?: (size: number) => ReactNode;
  label: string;
  count?: number;
  unassigned?: boolean;
  /** The avatar's size on the plain line when a layout asks for its own (the Pop sky band header, core POP_SKY_BAND.avatarPx). */
  avatarPx?: number;
}) {
  const { theme } = useTheme();
  if (themeKit(theme).head === "number") {
    const C = GRAPHITE_HEAD.chip;
    return (
      <span
        className="inline-flex items-center rounded-full bg-card shadow-[var(--soft-drop-m)]"
        style={{ height: C.height, paddingLeft: avatar ? C.padLeft : C.padRight, paddingRight: C.padRight, gap: C.gap, fontSize: C.text }}
      >
        {avatar?.(C.avatar)}
        <span className="font-medium text-muted-foreground">
          {label}
          {count != null && <span className="font-semibold tabular-nums text-foreground"> {count}</span>}
        </span>
      </span>
    );
  }
  if (unassigned) {
    return <span className="inline-flex items-center whitespace-nowrap rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium tabular-nums text-warning">{label}</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      {avatar?.(avatarPx ?? 18)}
      <span>
        {label}
        {count != null && <span className="tabular-nums"> {count}</span>}
      </span>
    </span>
  );
}

/** The row of people under the head, with the theme's gap. */
export function PeopleRow({ children, className, stacked }: { children: ReactNode; className?: string; /** One person a line (the Pop sky band header, beside the count). */ stacked?: boolean }) {
  const { theme } = useTheme();
  const chips = themeKit(theme).head === "number";
  if (stacked) {
    return (
      <div aria-label="Who's on it" className={cn("flex h-full flex-col items-start justify-between py-0.5 text-[15px] font-medium text-foreground", className)} style={{ gap: POP_SKY_BAND.peopleGap }}>
        {children}
      </div>
    );
  }
  return (
    <div
      aria-label="Who's on it"
      className={cn("flex flex-wrap items-center text-sm font-medium text-foreground", !chips && "gap-x-3 gap-y-1", className)}
      style={chips ? { gap: GRAPHITE_HEAD.chip.rowGap } : undefined}
    >
      {children}
    </div>
  );
}
