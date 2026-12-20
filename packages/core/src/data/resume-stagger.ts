// Back in the app, every live store used to catch up at the same moment: a
// pull, a delete check and often a private-rows check per store, for every
// tab the app had warmed, all on the first frames after the app came back.
// Their replies then rewrote each store's local copy on the JS thread, so the
// page you came back to was slow to answer a tap.
//
// A stagger runs those catch-ups one by one instead: the first after a short
// wait (the page draws and answers first), the rest a step apart, in rank
// order (resumeRank): the page you are on, then Home, then the pages pinned
// on the tab bar, then the rest. A run that is
// already waiting is not queued twice, and leaving the app again drops the
// runs still waiting (the next return queues them afresh). Realtime still delivers changes as
// they happen; this only spaces out the catch-up for what it missed.

import { reportError } from '../report';
import { STORE_MODULES } from '../store-modules';
import { ALL_MANIFESTS } from '../module-manifests';

/** The first catch-up waits this long after the app comes back. */
export const RESUME_FIRST_MS = 400;
/** Each next catch-up runs this long after the one before. */
export const RESUME_STEP_MS = 80;

type Timer = (cb: () => void, ms: number) => unknown;

/** Where the person is: the section on screen and the sections pinned on the tab bar. */
export interface ResumeContext {
  current: string | null;
  pinned: readonly string[];
}

let resumeContext: ResumeContext = { current: null, pinned: [] };
let homeCollections: ReadonlySet<string> = new Set();

/** Each app keeps this current from its tab bar (the section on screen and the pinned ones). */
export function setResumeContext(next: ResumeContext): void {
  resumeContext = next;
}

/** The tables Home reads (core home/use-home-data.ts registers them). */
export function setHomeCollections(collections: Iterable<string>): void {
  homeCollections = new Set(collections);
}

/**
 * A store's place in the catch-up order, lowest first: 0 the page on screen,
 * 1 Home, 2 a page pinned on the tab bar, 3 the rest. A section's id is its
 * module's id; Home's id is `home`.
 */
// A module with no section of its own shows inside the first module it requires
// or enhances (meals is Recipes' "This week" tab, home care sits in Setup).
const HOST_SECTION: Readonly<Record<string, string>> = Object.fromEntries(
  ALL_MANIFESTS.filter((m) => !m.section).map((m) => [m.id, (m.requires?.[0] ?? m.enhances?.[0] ?? m.id) as string]),
);
const hostSection = (moduleId: string): string => HOST_SECTION[moduleId] ?? moduleId;

export function resumeRank(
  collection: string,
  ctx: ResumeContext = resumeContext,
  home: ReadonlySet<string> = homeCollections,
): number {
  const modules = (STORE_MODULES[collection] ?? []).map(hostSection);
  const onHome = home.has(collection);
  const inSection = (id: string | null) => !!id && (id === 'home' ? onHome : modules.includes(id));
  if (inSection(ctx.current)) return 0;
  if (onHome) return 1;
  if (ctx.pinned.some(inSection)) return 2;
  return 3;
}

export function createResumeStagger(
  setTimer: Timer = (cb, ms) => setTimeout(cb, ms),
  firstMs: number = RESUME_FIRST_MS,
  stepMs: number = RESUME_STEP_MS,
) {
  const queue: { run: () => void; rank: number }[] = [];
  let running = false;

  const next = () => {
    const item = queue.shift();
    if (!item) {
      running = false;
      return;
    }
    try {
      item.run();
    } catch (err) {
      // One store's failed catch-up must not stop the others (or throw inside a timer).
      reportError('Store catch-up failed:', err);
    }
    setTimer(next, stepMs);
  };

  return {
    /** Queues `run` for the stagger, after every waiting run of the same or a lower rank. A run already waiting is not added again. */
    add(run: () => void, rank = 0): void {
      if (queue.some((q) => q.run === run)) return;
      const at = queue.findIndex((q) => q.rank > rank);
      if (at < 0) queue.push({ run, rank });
      else queue.splice(at, 0, { run, rank });
      if (running) return;
      running = true;
      setTimer(next, firstMs);
    },
    /** Drops a run that is still waiting (its store stopped). */
    remove(run: () => void): void {
      const i = queue.findIndex((q) => q.run === run);
      if (i >= 0) queue.splice(i, 1);
    },
    /** Drops every run still waiting (the app went to the background again). */
    clear(): void {
      queue.length = 0;
    },
    get waiting(): number {
      return queue.length;
    },
  };
}
