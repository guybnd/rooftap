// Home's today bar and the big card stack share one link (HOUP-932): the stack
// publishes where it is (its rank value and the card at each rank), and the bar
// reads it to put its mark there. One small store, so neither re-renders Home.
// `P` is how the stack holds its rank value: a shared value on the phone, a
// number on the web.

export interface NowCardRanks<P> {
  /** The stack's rank value: whole at rest, between two ranks while it steps. */
  pos: P;
  /** The rank of `ids[0]`. */
  rank0: number;
  /** The card at each rank from `rank0` (core nowStackRankWindow). */
  ids: readonly (string | null)[];
  /** The queue in its own order, for a drag along the bar (core nowStackScrubQueue). */
  queue?: readonly string[];
  /**
   * The phone stack takes a drag along the bar on the UI thread: the bar writes the queue place under
   * the finger to `to` (-1 when no finger is down), and on letting go the place to land on to `end`
   * first (-1: back to the nearest card). The cards fly through under the finger.
   */
  steer?: { to: P; end: P };
}

export interface NowCardLink<P> {
  get: () => NowCardRanks<P> | null;
  set: (ranks: NowCardRanks<P> | null) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createNowCardLink<P>(): NowCardLink<P> {
  let ranks: NowCardRanks<P> | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => ranks,
    set: (next) => {
      if (next === ranks) return;
      ranks = next;
      listeners.forEach((l) => l());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
