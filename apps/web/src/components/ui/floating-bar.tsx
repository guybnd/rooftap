// A bar or note that floats over a page (a selection's actions, Undo, the
// shopping trip): centred above the phone's tab bar and its raised capture
// button, which would otherwise cover it, and near the foot on a wide screen.

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function FloatingBar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="floating-bar"
      className={cn("fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 md:bottom-4", className)}
      {...props}
    />
  );
}
