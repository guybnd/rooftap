// One request for many callers at once. Several parts of the app often ask
// the server the same read at the same moment (on launch the Assistant's
// unread dot and its closed popup both asked for the status). A read wrapped
// in `shareInFlight` hands every caller that asks while a call is out the
// same promise, so the server sees one request. The next call after it
// settles asks again, so nothing is cached past the answer.
//
// A caller that just wrote (marked a chat read, confirmed a change) must not
// join a request that left before its write: `.fresh()` always starts a new
// request, and callers that ask after it share that one instead.
//
// Only for reads with no arguments and no side effects.
export interface SharedRead<T> {
  (): Promise<T>;
  /** Starts a new request even while one is out; later callers share this one. */
  fresh(): Promise<T>;
}

export function shareInFlight<T>(read: () => Promise<T>): SharedRead<T> {
  let pending: Promise<T> | null = null;
  const start = (): Promise<T> => {
    const run = read().finally(() => {
      if (pending === run) pending = null;
    });
    pending = run;
    return run;
  };
  const shared = (() => pending ?? start()) as SharedRead<T>;
  shared.fresh = start;
  return shared;
}
