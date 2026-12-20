// A section root's first visit mounts its screen after the page slide, not
// in the tap's commit. Mounting a section (its lists, stores, fetches and
// effects) took 100-450ms of JS on a first visit, and the slide only starts
// once that commit is done, so a tap sat still before anything moved. Now
// the tap commits an empty page over the ground (the glow and texture
// already sit behind every section root), the slide starts at once, and the
// screen mounts when the slide lands. It fades in on Hearth's `fast` step
// while its cards, list groups and Hero lede cascade in (Hearth's Arrive,
// @homeup/ui ArriveView).
//
// The first section the app opens on mounts at once, and so does every
// section under still motion: there is no slide to wait for. A section the
// app opens in the background while it idles (tab-warmup.ts, HOUP-716)
// mounts at once too: it is off screen, so there is no tap to keep quick.
// Later visits find the screen already mounted.
//
// Under Pop's sweep and Graphite's rise the navigator's slide is never seen
// (both pages hold still while the theme moves them), so a first visit does
// not wait for it either: the page mounts as soon as the page you left has
// set its stickers moving off (pop-page-sweep.tsx pageLeaving). They move on
// the UI thread, so the mount's JS no longer delays anything on screen, and
// the new stickers land once the old ones are gone. The slide's end stays
// the backstop.
import * as React from 'react';
import { Animated } from 'react-native';
import { MOTION_DURATIONS_MS, useNavShiftMs, useNavSpeed } from '@homeup/core';
import { ArriveScope, useStillMotion, useThemeMaterial } from '@homeup/ui';
import { pageLeaving } from './pop-page-sweep';
import { switchDrawn, switchMounting } from '@/lib/switch-times';

// Set once the app's first section root has mounted.
let launched = false;

// Lands the mount even if the navigator never reports the slide's end.
const FALLBACK_SLACK_MS = 150;

export type TransitionEvents = {
  addListener: (type: 'transitionEnd' | 'focus' | 'blur', listener: () => void) => () => void;
  isFocused?: () => boolean;
};

export function DeferredScene({ navigation, children }: { navigation: TransitionEvents; children: React.ReactNode }) {
  const shiftMs = useNavShiftMs();
  const reduceMotion = useStillMotion();
  // Still motion (or a still theme) switches with no slide to wait behind.
  // A page move of the theme's own (theme kit `page`: Pop's sweep, Graphite's rise).
  const page = useThemeMaterial().kit.page;
  const navSpeed = useNavSpeed();
  // Graphite's rise follows the Plain animation choice, as its tab change does (Pop's opening keeps its old rule).
  const moves = page === 'sweep' || (page === 'rise' && navSpeed !== 'plain');
  // The page the app opens on: under Pop it arrives too (its stickers land; Graphite's parts rise), though it has no slide to wait behind.
  const [opens] = React.useState(() => !launched && moves && !reduceMotion);
  // A visit the person tapped to (not the app's opening, not a page opened in the background), for the page switch timings.
  const [tapped] = React.useState(() => launched && navigation.isFocused?.() !== false);
  const [ready, setReady] = React.useState(() => {
    // Opened in the background (a warmed tab): nothing is on screen to wait for.
    if (navigation.isFocused?.() === false) return true;
    if (launched) return reduceMotion;
    launched = true;
    return true;
  });
  const [fade] = React.useState(() => new Animated.Value(ready || reduceMotion ? 1 : 0));
  // Mounted while the old page is still leaving: its fade waits until that page is gone, so the two never show together.
  const [fadeAfterMs, setFadeAfterMs] = React.useState(0);

  // A tapped first visit: the page switch timings count it as one (lib/switch-times.ts). In the tap's commit, before any frame.
  const switchId = React.useRef(0);
  React.useLayoutEffect(() => {
    if (tapped) switchId.current = switchMounting();
  }, [tapped]);

  React.useEffect(() => {
    if (ready) return;
    let live = true;
    const land = () => {
      if (live) setReady(true);
    };
    const unsubscribe = navigation.addListener('transitionEnd', land);
    const timer = setTimeout(land, shiftMs + FALLBACK_SLACK_MS);
    // The old page hears its blur after this commit: look for its move on the next turn.
    const look = moves
      ? setTimeout(
          () =>
            void pageLeaving()?.then((goneAt) => {
              if (!live) return;
              setFadeAfterMs(Math.max(0, goneAt - Date.now()));
              setReady(true);
            }),
          0
        )
      : undefined;
    return () => {
      live = false;
      unsubscribe();
      clearTimeout(timer);
      if (look) clearTimeout(look);
    };
  }, [ready, navigation, shiftMs, moves]);

  // Whether this mount arrives (a first visit that waited for its slide),
  // fixed when the screen mounts.
  // Not on Graphite with the Plain animation choice: most of its parts take turns only in the rise, so the
  // few older blocks (the Hero number) cascaded in alone after the rest. The page fades in whole instead.
  const [arrives] = React.useState(() => (page === 'rise' && !moves ? false : !ready || opens));

  React.useEffect(() => {
    if (!ready) return;
    if (tapped) switchDrawn(switchId.current);
    // The page fades in as a whole while its blocks cascade over it, so
    // the parts that aren't blocks (stat rows, search, chips) and rows a
    // list mounts a beat later come in softly too instead of popping.
    Animated.timing(fade, { toValue: 1, duration: MOTION_DURATIONS_MS.fast, delay: fadeAfterMs, useNativeDriver: true }).start();
    // Started once, when the page mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fade]);

  if (!ready) return null;
  // The cascade starts when the page's first block shows, not when the page mounts: a page can
  // sit on "Loading" for seconds (a cold start, a signed-in tree that mounts twice) before it has anything to show.
  // A page that does not arrive still gets a closed scope: a loading shape opens it again, so the
  // content that replaces the shape lands (ui skeleton.tsx, HOUP-719).
  // Graphite with Plain gets no scope at all, so its few older blocks never cascade alone (see `arrives`).
  const plainRise = page === 'rise' && !moves;
  const body = arrives ? <ArriveScope fromFirst>{children}</ArriveScope> : plainRise ? children : <ArriveScope closed>{children}</ArriveScope>;
  return <Animated.View style={{ flex: 1, opacity: fade }}>{body}</Animated.View>;
}
