// Plugs the web's haptics into core's door (core feel.ts), so a shared hook can
// play a pulse in a browser that has them (Android). Imported once by
// components/app-toast-door.tsx, which the root layout mounts.
import { setFeel, type Feel } from '@homeup/core';
import { commit, success, tick, warn } from '@/lib/haptics';

const PULSE: Record<Feel, () => void> = {
  select: tick,
  tick,
  commit,
  success,
  warn,
  error: warn,
  remove: commit,
  celebrate: success,
};

setFeel((kind) => PULSE[kind]());
