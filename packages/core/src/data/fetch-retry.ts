// A failed read of the household is usually a dropped request: the device woke
// up, switched networks, or the server restarted. Both apps' data caches keep
// what is on screen and try again quietly through this.

/** Quiet tries after a failed household fetch. */
export const FETCH_RETRY_DELAYS_MS = [2_000, 6_000, 15_000];

export interface FetchRetry {
  /** What a try runs. A data cache's fetch reports to this, so it is named once it exists. */
  use(run: () => unknown): void;
  /** The fetch failed: tries again later. False once the quiet tries are used up and none follows. */
  failed(): boolean;
  /** The fetch worked, or the caller starts over: forgets the failures and any try still waiting. */
  reset(): void;
}

export interface FetchRetryOptions {
  /** Keeps trying at this pace once the quiet tries are used up, for an app with no error to show. */
  after?: number;
  /** Asked when a try is due: false skips it, for an app that fetches by itself when it is looked at again. */
  due?: () => boolean;
}

export function createFetchRetry({ after, due }: FetchRetryOptions = {}): FetchRetry {
  let run: () => unknown = () => {};
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return {
    use(next) {
      run = next;
    },
    failed() {
      stop();
      const delay = FETCH_RETRY_DELAYS_MS[failures++] ?? after;
      if (delay === undefined) return false;
      timer = setTimeout(() => {
        timer = null;
        if (!due || due()) run();
      }, delay);
      return true;
    },
    reset() {
      stop();
      failures = 0;
    },
  };
}
