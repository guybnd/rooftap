// Plugs the phone's toast into core's message door (core app-toast.ts), so a
// shared hook can say something to the person. Imported once by app/_layout.tsx.
import { setAppToast, type AppToastOptions } from '@homeup/core';
import { dismissToast, toast } from '@homeup/ui';

// The toast on show for each named pill: a new one takes its place.
const pills = new Map<string, string>();

function show(kind: 'message' | 'success' | 'error') {
  return (text: string, o?: AppToastOptions) => {
    if (!o) return toast[kind](text);
    const { action, pill, onClosed, ...rest } = o;
    const last = pill ? pills.get(pill) : undefined;
    const id: string = toast[kind](text, {
      ...rest,
      ...(action && { action: { label: action.label, onPress: action.run } }),
      onDismiss: () => {
        // A newer one of the same pill took its place: replaced, not closed.
        if (pill && pills.get(pill) !== id) return;
        if (pill) pills.delete(pill);
        onClosed?.();
      },
    });
    if (pill) pills.set(pill, id);
    if (last) dismissToast(last);
    return id;
  };
}

setAppToast({ message: show('message'), success: show('success'), error: show('error') });
