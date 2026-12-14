// HOUP-836 (pick rentlog A): the rent grid on a place's page. Twelve stickers
// for the year in rows of six: in, late, missing (dashed) and months still to
// come. Tap one to log it. Numbers and colours come from core RENT_GRID_LOOK,
// ported from the mock; the cells from rentYearCells.
// Web twin: apps/web/src/components/places/month-grid.tsx.
import * as React from "react";
import { Pressable, View } from "react-native";
import { RENT_GRID_LOOK as L, type RentCell } from "@homeup/core";
import { Text, cn, useThemeMaterial } from "@homeup/ui";

export function MonthGrid({
  cells,
  selected,
  onPick,
}: {
  cells: readonly RentCell[];
  selected?: string | null;
  onPick: (cell: RentCell) => void;
}) {
  const { pop, scheme } = useThemeMaterial();
  const night = scheme === "dark";
  const rows: RentCell[][] = [];
  for (let i = 0; i < cells.length; i += L.columns)
    rows.push(cells.slice(i, i + L.columns));
  return (
    <View style={{ gap: L.gap }}>
      {rows.map((row, r) => (
        <View key={r} className="flex-row" style={{ gap: L.gap }}>
          {row.map((c) => {
            const filled = c.state === "in" || c.state === "late";
            const popStyle = pop
              ? {
                  backgroundColor: L.fill[c.state][night ? "night" : "day"],
                  borderColor: night
                    ? filled
                      ? L.fill[c.state].night
                      : "rgba(255,255,255,0.35)"
                    : L.ink,
                }
              : undefined;
            const ink = pop
              ? night && !filled
                ? undefined
                : L.ink
              : undefined;
            return (
              <Pressable
                key={c.month}
                accessibilityRole="button"
                accessibilityLabel={c.description}
                accessibilityState={{ selected: selected === c.month }}
                onPress={() => onPick(c)}
                className={cn(
                  "flex-1 items-center border-border bg-card",
                  !pop && c.state === "in" && "bg-success/25",
                  !pop && c.state === "late" && "bg-warning/30",
                )}
                style={[
                  {
                    borderWidth: L.border,
                    borderRadius: L.radius,
                    paddingVertical: L.padY,
                    paddingHorizontal: L.padX,
                    borderStyle: c.state === "missing" ? "dashed" : "solid",
                  },
                  popStyle,
                  // The picked month lifts with a thicker edge (no mock state:
                  // the mock has no picked month).
                  selected === c.month
                    ? {
                        borderWidth: L.border + 1.5,
                        transform: [{ translateY: -3 }],
                        boxShadow: `0 3px 0 ${ink ?? "rgba(0,0,0,0.6)"}`,
                      }
                    : null,
                ]}
              >
                <Text
                  className={cn(
                    "font-semibold",
                    !ink &&
                      (c.state === "upcoming"
                        ? "text-muted-foreground"
                        : "text-foreground"),
                  )}
                  style={{ fontSize: L.labelSize, color: ink }}
                >
                  {c.label}
                </Text>
                <Text
                  className={cn("font-heading", !ink && "text-foreground")}
                  style={{
                    fontSize: L.daySize,
                    minHeight: L.daySize * 1.3,
                    color: ink,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {c.day}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
