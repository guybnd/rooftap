"use client";

import { CalendarDays, Eye, ClipboardCheck, SkipForward, RotateCcw, Bookmark } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type { ApartmentQuickFilter } from '@homeup/core';

interface DashboardStatsProps {
  /** What each tile opens (core useQuickFilter). */
  counts: Record<ApartmentQuickFilter, number>;
  activeFilter: ApartmentQuickFilter;
  onFilterChange: (filter: ApartmentQuickFilter) => void;
}

// Hearth v2: the quick-filter tiles under the Home search Hero lede.
// - H1: no Total/All tile. The Hero counts the listings in play, and "all" is
//   simply the unfiltered list (tap the active tile again to clear it), so a
//   Total tile only restated the lede.
// - H2: coral marks the active (interactive) tile only; a value takes a status
//   hue only when it is a state (Rebook).
// - Empty chrome: a tile with nothing in it hides unless it is the active one.
// Mirrors apps/mobile/src/features/homesearch/dashboard-stats.tsx.
export function DashboardStats({ counts, activeFilter, onFilterChange }: DashboardStatsProps) {
  const stats: { key: ApartmentQuickFilter; icon: typeof Bookmark; label: string; value: number; valueClassName?: string }[] = [
    { key: "to-book", icon: Bookmark, label: "To book", value: counts["to-book"] },
    { key: "has-appointment", icon: CalendarDays, label: "Booked", value: counts["has-appointment"] },
    { key: "viewed", icon: Eye, label: "Visited", value: counts.viewed },
    { key: "rebook", icon: RotateCcw, label: "Rebook", value: counts.rebook, valueClassName: "text-warning" },
    { key: "needs-score", icon: ClipboardCheck, label: "To score", value: counts["needs-score"] },
    { key: "skipped", icon: SkipForward, label: "Skipped", value: counts.skipped },
  ];
  const visible = stats.filter((s) => s.value > 0 || s.key === activeFilter);
  if (visible.length === 0) return null;

  return (
    <div role="group" aria-label="Quick filters" className="mb-6 grid grid-cols-3 gap-2 sm:grid-cols-6">
      {visible.map((stat) => {
        const active = activeFilter === stat.key;
        return (
          <button
            key={stat.key}
            type="button"
            aria-pressed={active}
            onClick={() => onFilterChange(active ? "all" : stat.key)}
            className={cn(
              "flex min-h-[52px] min-w-0 flex-col gap-1 rounded-xl px-3 py-2.5 text-left transition-colors active:scale-[0.97]",
              active ? "bg-primary/10 ring-1 ring-inset ring-primary/40" : "bg-muted/40 hover:bg-muted/60"
            )}
          >
            <span
              className={cn(
                "flex items-center gap-1 whitespace-nowrap text-xs font-medium",
                active ? "text-primary" : "text-muted-foreground"
              )}
            >
              <stat.icon className="h-3 w-3 shrink-0" />
              {stat.label}
            </span>
            <span className={cn("text-sm font-semibold tabular-nums text-foreground", stat.value > 0 && stat.valueClassName)}>
              {stat.value}
            </span>
          </button>
        );
      })}
    </div>
  );
}
