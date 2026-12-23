"use client";

// Plugs the web app's toast into core's message door (core app-toast.ts), so a
// shared hook can say something to the person. Mounted once in the root layout.
import "@/lib/feel-door"; // and a shared hook's pulses play through the web's own haptics
import "@/lib/use-save-settings"; // core settings hooks save through this app from any page
import { setAppToast, type AppToastOptions } from "@homeup/core";
import { toast } from "@/lib/toast";

/**
 * The door's words in the web toast's own: a toast with the same id takes the place of the last one.
 * Sonner keeps a toast up while the pointer is on it, so it reports its own closing.
 */
function options(o?: AppToastOptions) {
  if (!o) return undefined;
  const { action, pill, onClosed, placement: _placement, ...rest } = o;
  return { ...rest, ...(pill && { id: pill }), ...(onClosed && { onDismiss: onClosed, onAutoClose: onClosed }), ...(action && { action: { label: action.label, onClick: action.run } }) };
}

setAppToast({
  message: (text, o) => toast(text, options(o)),
  success: (text, o) => toast.success(text, options(o)),
  error: (text, o) => toast.error(text, options(o)),
});

export function AppToastDoor() {
  return null;
}
