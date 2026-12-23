// Every hook or component a test mounts comes down when that test ends
// (HOUP-1166). Testing Library does this by itself only where `afterEach` is a
// global, which it is not here: a hook left mounted drew once more after its
// page was gone, and the whole run failed with "window is not defined" though
// every test had passed.
import { afterEach } from 'vitest';

if (typeof window !== 'undefined') {
  const { cleanup } = await import('@testing-library/react');
  afterEach(cleanup);
}
