// Cold start (HOUP-956): Home's route file and the modules it imports run the
// first time expo-router draws Home, after sign-in is checked. That was a big
// part of "Draw Home" on Guy's phone. The fonts load natively first and the JS
// thread mostly waits for them, so Home's code runs in that wait instead.
//
// Only a start that goes to Home loads it (the boot gate's early answer says
// signed in). A module runs once: the router gets the same loaded module when
// it draws Home. Production only: a dev build loads every route at start.
import { reportError } from '@homeup/core';
import { peekBootGate } from './boot-gate';

let warmed = false;

/** Loads Home's code once, after the current frame. Returns a cancel. */
export function warmHomeCode(load: () => unknown = loadHome): () => void {
  if (warmed) return () => {};
  const timer = setTimeout(() => {
    warmed = true;
    try {
      load();
    } catch (error) {
      // Metro keeps a module that threw as failed: the router gets the same error when it draws Home.
      reportError("Loading Home's code early failed:", error);
    }
  }, 0);
  return () => clearTimeout(timer);
}

/** Loads Home's code once the boot gate's early answer says the start goes to Home. Returns a cancel. */
export function warmHomeWhenSignedIn(): () => void {
  let live = true;
  let cancel = () => {};
  peekBootGate()
    ?.then((gate) => {
      if (live && gate.server && gate.signedIn) cancel = warmHomeCode();
    })
    .catch(() => {
      // The gate reads again by itself; no warm-up then.
    });
  return () => {
    live = false;
    cancel();
  };
}

function loadHome(): unknown {
  return require('../app/(tabs)/home/index');
}
