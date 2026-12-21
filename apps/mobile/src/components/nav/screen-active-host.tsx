// Tells the loops on a tab page whether the page is on screen (HOUP-980).
//
// Tab pages stay mounted when you leave them, so a breathing card edge or a
// pulsing meter kept waking the UI thread every frame behind the page you
// were on. This leaf marks its page active while it has focus, so every loop
// below it (@homeup/ui useLoop, useLoopsAwake) holds while the page is out of
// sight. It is a small leaf on purpose: only it renders on a focus change,
// and its children are the same element, so the page body does not redraw;
// only the loops that read the flag do.
//
// A page you leave keeps its loops running a while longer, past the page
// slide and the theme's own page moves, so nothing changes while it can
// still be seen. A page you come to starts them at once.
import * as React from 'react';
import { ScreenActiveProvider } from '@homeup/ui';
import type { TransitionEvents } from './deferred-scene';

// Well past the longest page move (the smooth slide is 550ms; Pop's sweep and Graphite's rise are shorter than this).
export const SCREEN_HOLD_AFTER_MS = 1500;

export function ScreenActiveHost({ navigation, children }: { navigation: TransitionEvents; children: React.ReactNode }) {
  const [active, setActive] = React.useState(() => navigation.isFocused?.() !== false);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const offFocus = navigation.addListener('focus', () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      setActive(true);
    });
    const offBlur = navigation.addListener('blur', () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setActive(false), SCREEN_HOLD_AFTER_MS);
    });
    return () => {
      offFocus();
      offBlur();
      if (timer) clearTimeout(timer);
    };
  }, [navigation]);
  return <ScreenActiveProvider active={active}>{children}</ScreenActiveProvider>;
}
