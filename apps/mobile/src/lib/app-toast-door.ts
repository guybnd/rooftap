// Plugs the phone's toast into core's message door (core app-toast.ts), so a
// shared hook can say something to the person. Imported once by app/_layout.tsx.
import { setAppToast, type AppToastOptions } from '@homeup/core';
import { dismissToast, toast } from '@homeup/ui';

// The toast on show for each named pill: a new one takes its place.
const pills = new Map<string, string>();

function show(kind: 'message' | 'success' | 'error') {
  return (text: string, o?: AppToastOptions) => {
    if (!o) return toast[kind](text);
    const { action, pill, ...rest } = o;
    const last = pill ? pills.get(pill) : undefined;
    if (last) dismissToast(last);
    const id = toast[kind](text, { ...rest, ...(action && { action: { label: action.label, onPress: action.run } }) });
    if (pill) pills.set(pill, id);
    return id;
  };
}

setAppToast({ message: show('message'), success: show('success'), error: show('error') });
