// Plugs the phone's haptics into core's door (core feel.ts), so a shared hook
// can play a pulse. Imported once by app/_layout.tsx.
import { setFeel } from '@homeup/core';
import { haptics } from '@homeup/ui';

setFeel((kind) => haptics[kind]());
