// The cold-boot gate's reads (app/index.tsx), started early: the stored
// server and whether a session is kept. Both read SecureStore (Android
// Keystore decrypts), which took their turn only after the fonts loaded and
// the first screen drew. The root layout starts them as its code loads, so
// they run while the fonts load, and the gate finds them done.
import { getStoredServer, type ServerSelection } from './server-config';
import { getSupabaseClient, hasStoredSession } from './supabase-client';

export interface BootGate {
  server: ServerSelection | null;
  signedIn: boolean;
}

function readBootGate(): Promise<BootGate> {
  return getStoredServer().then(async (server) => {
    if (!server) return { server: null, signedIn: false };
    // Bind the client now, so its token refresh starts at once too.
    getSupabaseClient(server.config);
    return { server, signedIn: await hasStoredSession(server.config) };
  });
}

/** An early answer nobody took by then is dropped (the start skipped the gate, say a deep link). */
export const BOOT_GATE_KEEP_MS = 10_000;

let early: Promise<BootGate> | undefined;

/** Starts the gate's reads. Safe to call more than once. */
export function prefetchBootGate(): void {
  if (early) return;
  const p = readBootGate();
  early = p;
  const drop = () => {
    if (early === p) early = undefined;
  };
  // A failed early read is read again by the gate itself; an untaken answer goes stale.
  p.then(() => setTimeout(drop, BOOT_GATE_KEEP_MS), drop);
}

/** The early reads, if started and not taken yet, without taking them (lib/boot-warm.ts). */
export function peekBootGate(): Promise<BootGate> | undefined {
  return early;
}

/** The early reads, once; any later call reads afresh (after a sign-out the answer differs). */
export function takeBootGate(): Promise<BootGate> {
  const p = early ?? readBootGate();
  early = undefined;
  return p;
}
