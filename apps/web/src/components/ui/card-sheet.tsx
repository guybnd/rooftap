"use client";

// A bottom sheet on a phone and a centred card on a wide window, in the one
// finish the app's small sheets have. Give it content; `className` only for
// what differs (a height, an inset).
import { BottomSheet, type BottomSheetProps } from "@/components/ui/bottom-sheet";
import { cn } from "@/lib/utils";

export function CardSheet({ className, ...props }: Omit<BottomSheetProps, "overlayClassName" | "handleClassName">) {
  return (
    <BottomSheet
      overlayClassName="bg-black/40"
      className={cn(
        "rounded-t-2xl border-t border-border bg-popover/95 text-popover-foreground shadow-2xl shadow-black/50 backdrop-blur-xl",
        "pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border",
        className,
      )}
      handleClassName="sm:hidden"
      {...props}
    />
  );
}
