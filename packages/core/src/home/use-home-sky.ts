'use client';

// What Home's weather spot shows, on both apps: the weather, its waiting place, the hourly ribbon, or why there is none.

import { useEffect, useMemo, useState } from 'react';
import { buildDayRibbon, skyHeadline, weatherWaiting, type WeatherData } from '../weather-tips';
import type { HeroItem } from '../hero';

export interface HomeSkyInput {
  /** The Weather tile is on. */
  on: boolean;
  weather: WeatherData | null;
  /** The forecast did not load. */
  failed: boolean;
  lat: number | null | undefined;
  lng: number | null | undefined;
  now: Date;
  today: string;
  /** Today's items: each open one with a time puts a dot on its hour. */
  items: readonly HeroItem[];
  /** 48 hours for a ribbon that scrolls, not 12. */
  long?: boolean;
  /** The theme draws a waiting place for the weather (Graphite's pill). */
  hasWaitingPlace: boolean;
}

export function useHomeSky({ on, weather, failed, lat, lng, now, today, items, long = false, hasWaitingPlace }: HomeSkyInput) {
  const sky = on ? weather : null;
  // On, and the household has a place, but the forecast is not here yet.
  const waiting = weatherWaiting(on, weather, failed, lat, lng);
  // The pill grows out of its waiting place only when that place was on screen (HOUP-764); one that is there from the start just arrives.
  const [grow, setGrow] = useState(false);
  if (hasWaitingPlace && waiting && !sky && !grow) setGrow(true);
  // Once the pill has mounted it has read `grow`, so the latch clears for a later mount.
  useEffect(() => {
    if (sky && grow) setGrow(false);
  }, [sky, grow]);
  const hours = useMemo(
    () => (sky ? buildDayRibbon(sky, items.filter((i) => i.dueTime && !i.done).map((i) => `${today}T${i.dueTime}`), { long }) : []),
    [sky, items, today, long],
  );
  const noPlace = lat == null || lng == null;
  return {
    sky,
    waiting,
    grow,
    headline: sky ? skyHeadline(sky, now).text : '',
    hours,
    /** Weather is on but there is none to show: say why, so the spot is not just empty. */
    note: !on || weather ? null : noPlace ? ('noLocation' as const) : failed ? ('unavailable' as const) : null,
  };
}
