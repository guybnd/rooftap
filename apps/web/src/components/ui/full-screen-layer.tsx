"use client";

// The one layer that covers the whole app (cook mode, a photo, a document
// preview, a popup with its own scrim). The routed region is its own stacking
// context, so a `fixed inset-0` drawn in place sits under the top bar, the
// phone tab bar and the capture button whatever its z-index, and its own
// buttons there cannot be tapped. This one is drawn on the body.
// lib/full-screen-layer.test.ts keeps every other one out.
//
// A sheet with fields or a drag to close is `BottomSheet`, not this.

import { useSyncExternalStore, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const never = () => () => {};

export function FullScreenLayer({ className, ...props }: ComponentProps<"div">) {
  // The server and the first hydrating render have no body to draw on.
  const onClient = useSyncExternalStore(never, () => true, () => false);
  if (!onClient) return null;
  return createPortal(<div data-slot="full-screen-layer" className={cn("fixed inset-0 z-50", className)} {...props} />, document.body);
}
