import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * The strip at the top of the page that a small status chip floats in (Refreshing, Offline, Syncing). It sticks to
 * the top of the scroller and takes no room, so nothing below moves when a chip comes or goes. A chip sits in the
 * middle and lets clicks through: a page's bar has its buttons at the right. With two chips up, only the first shows,
 * so they never lie on each other. It paints over every
 * sticky bar a page draws (z-30 at most, status-rail.test.ts), and under sheets and menus, which start at z-50.
 */
export function StatusRail({ className, ...props }: ComponentProps<"div">) {
  return <div data-status-rail="" className={cn("pointer-events-none sticky top-0 z-40 h-0 [[data-status-rail]~&]:hidden", className)} {...props} />;
}
