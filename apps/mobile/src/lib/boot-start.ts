// The first module the app runs (index.js imports it before anything else):
// it notes when the app's code began to run, for the startup timeline
// (lib/boot-timeline.ts, core boot-timeline.ts). It imports nothing, so the
// time is taken before the rest of the code loads.
const g = globalThis as { __rooftapCodeStart?: number };
if (g.__rooftapCodeStart === undefined) g.__rooftapCodeStart = performance.now();

export {};
