// Waiting on (HOUP-837, pick 3 B): the yellow sticker on a waiting to-do's
// row, "Waiting on Mira · 9 days". Mock: 24px high, 0 9px padding, 2px ink
// border, full round, 600 12px, sun fill, a clock. Phone twin:
// apps/mobile/src/components/waiting/waiting-sticker.tsx.
import { Clock } from "@/components/ui/icons";

export function WaitingSticker({ label }: { label: string }) {
  return (
    <span
      data-hue="sun"
      style={{ backgroundColor: "var(--pop-tile, var(--hue-tile))" }}
      className="mt-1 inline-flex h-6 w-fit max-w-full items-center gap-[5px] whitespace-nowrap rounded-full border-2 border-foreground px-[9px] text-xs font-semibold text-foreground"
    >
      <Clock className="size-3.5 shrink-0" strokeWidth={2.2} />
      <span className="truncate">{label}</span>
    </span>
  );
}
