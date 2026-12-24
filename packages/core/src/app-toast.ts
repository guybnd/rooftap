// Message door. A hook in core that has something short to say to the person
// (a save the server refused, a connection made) says it here, and each app
// shows it with its own toast. Each app plugs its toast in once, where it
// starts: web components/app-toast-door.tsx, phone app/_layout.tsx.
// Before that (and in tests that plug in nothing) a message goes nowhere.

export interface AppToastOptions {
  /** A second, quieter line. */
  description?: string;
  /** How long it shows, in ms; each app's own default without it. */
  duration?: number;
  /** One button on the message, such as Undo (core undo-toast.ts). */
  action?: { label: string; run: () => void };
  /** A message with the same pill name takes the place of the last one, so a run of taps shows one message, not a stack. */
  pill?: string;
  /** The message is gone for good, however it went. A newer one of the same pill taking its place does not count. */
  onClosed?: () => void;
  /** Which edge of the phone's screen it sits at; the phone's own default without it. The web app has one place. */
  placement?: 'top' | 'bottom';
}

export interface AppToast {
  message: (text: string, options?: AppToastOptions) => unknown;
  success: (text: string, options?: AppToastOptions) => unknown;
  error: (text: string, options?: AppToastOptions) => unknown;
}

/** A message that nobody sees still ends: what waits for its Undo to go must happen. */
const unseen = (_text: string, o?: AppToastOptions) => void (o?.onClosed && setTimeout(o.onClosed, o.duration ?? 0));
const silent: AppToast = { message: unseen, success: unseen, error: unseen };

let shown: AppToast = silent;

/** Plugs in the app's own toast; null takes it out again. */
export function setAppToast(next: AppToast | null): void {
  shown = next ?? silent;
}

/** Shows a message in the running app. */
export const appToast: AppToast = {
  message: (text, options) => shown.message(text, options),
  success: (text, options) => shown.success(text, options),
  error: (text, options) => shown.error(text, options),
};
