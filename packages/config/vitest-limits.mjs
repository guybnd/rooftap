// The one time limit for tests and hooks in every vitest config.
//
// A test's time limit is there to stop a hang, not to measure speed. The CI
// machine runs several jobs at once, and at three times its core count a test
// that reads the whole source tree takes four to five times longer than on an
// idle machine. A cold import of @homeup/core alone has taken over 10 seconds
// there. So the limit is far above that: only a real hang reaches it.
//
// Every vitest config spreads this into `test`, and no test sets its own limit
// (apps/web/src/lib/test-time-limits.test.ts).
export const testLimits = { testTimeout: 180_000, hookTimeout: 180_000 };
