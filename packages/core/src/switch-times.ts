// Page switch timings on a real phone, with no computer attached: each tap on
// the tab bar records how long the page took, and Settings > About shows the
// last ones (phone lib/switch-times.ts records, this file does the sums).
//
// Three numbers per switch, all from the finger going down:
// - Moved: the first frame after the tap's commit. Until then nothing on
//   screen can move, so this is the tap's own JS cost.
// - Drawn: a first visit's page has mounted and drawn its first frame (a
//   revisit is drawn when it moved: its page was there already).
// - Settled: no frame came more than `SWITCH_TIMES.lateMs` late for
//   `SWITCH_TIMES.quietMs`, so the page answers the next tap at once. Late
//   frames here are the page's data, effects and list rows landing.
// And the longest single stall between two frames in that time.

export const SWITCH_TIMES = {
  /** How many switches the panel keeps. */
  keep: 12,
  /** A frame this late is a stall. */
  lateMs: 50,
  /** Settled after this long with no stall. */
  quietMs: 300,
  /** Gives up waiting for the page to settle after this long. */
  giveUpMs: 4000,
} as const;

export type SwitchTime = {
  /** The page's path. */
  page: string;
  /** Whether the page mounted on this switch (it was not open yet). */
  first: boolean;
  movedMs: number | null;
  drawnMs: number | null;
  settledMs: number | null;
  longestStallMs: number;
};

/** One switch as it happens: times from the tap, in ms. */
export class SwitchRecorder {
  private moved: number | null = null;
  private drawn: number | null = null;
  private first = false;
  private longest = 0;
  private lastFrame: number;
  private quietSince: number;
  private done = false;

  constructor(
    readonly page: string,
    private readonly tapAt: number
  ) {
    this.lastFrame = tapAt;
    this.quietSince = tapAt;
  }

  /** The page on this switch mounts now (a first visit). */
  mounting(): void {
    this.first = true;
  }

  /** A frame came at `at`. Returns the finished switch once it has settled or given up. */
  frame(at: number, pageDrawn: boolean): SwitchTime | null {
    if (this.done) return null;
    const gap = at - this.lastFrame;
    this.lastFrame = at;
    if (gap > this.longest) this.longest = gap;
    if (this.moved === null) this.moved = at - this.tapAt;
    if (this.drawn === null && (pageDrawn || !this.first)) this.drawn = at - this.tapAt;
    if (gap > SWITCH_TIMES.lateMs) this.quietSince = at;
    const settled = this.drawn !== null && at - this.quietSince >= SWITCH_TIMES.quietMs;
    const gaveUp = at - this.tapAt >= SWITCH_TIMES.giveUpMs;
    if (!settled && !gaveUp) return null;
    this.done = true;
    return {
      page: this.page,
      first: this.first,
      movedMs: this.moved,
      drawnMs: this.drawn,
      // Never before the page moved or drew: a switch with no stall at all settles when its page is there.
      settledMs: settled ? Math.max(this.quietSince - this.tapAt, this.moved ?? 0, this.drawn ?? 0) : null,
      longestStallMs: Math.round(this.longest),
    };
  }
}

/** Newest first, at most `SWITCH_TIMES.keep`. */
export function keepSwitch(list: readonly SwitchTime[], next: SwitchTime): SwitchTime[] {
  return [next, ...list].slice(0, SWITCH_TIMES.keep);
}

/** The middle value, or null for none. */
export function medianMs(values: readonly (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2);
}

/** "340 ms", "1.2 s", or a dash for none. */
export function formatSwitchMs(ms: number | null): string {
  if (ms === null) return '–';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

/** The usual first visit and revisit: median ms to drawn and to settled. */
export function switchSummary(list: readonly SwitchTime[]): {
  first: { drawnMs: number | null; settledMs: number | null; count: number };
  again: { drawnMs: number | null; settledMs: number | null; count: number };
} {
  const sum = (rows: readonly SwitchTime[]) => ({
    drawnMs: medianMs(rows.map((r) => r.drawnMs)),
    settledMs: medianMs(rows.map((r) => r.settledMs)),
    count: rows.length,
  });
  return { first: sum(list.filter((r) => r.first)), again: sum(list.filter((r) => !r.first)) };
}
