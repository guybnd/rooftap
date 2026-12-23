// @vitest-environment jsdom
// HOUP-1191: what Home's weather spot shows, once for the phone and the web.
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { HeroItem } from '../hero';
import type { WeatherData } from '../weather-tips';
import { useHomeSky, type HomeSkyInput } from './use-home-sky';

afterEach(cleanup);

const weather: WeatherData = {
  tempC: 18, weatherCode: 3, highC: 21, lowC: 12,
  ahead: { times: ['2026-10-19T13:00', '2026-10-19T14:00'], tempC: [18, 19], precipitationProbability: [0, 0] },
};
const item = (dueTime: string, done = false) => ({ id: dueTime, dueTime, done }) as HeroItem;
const input: HomeSkyInput = {
  on: true, weather: null, failed: false, lat: -33, lng: 151, now: new Date(2026, 9, 19, 13), today: '2026-10-19',
  items: [item('14:30'), item('13:15', true)], hasWaitingPlace: true,
};
const mount = (over: Partial<HomeSkyInput> = {}) => renderHook((p: HomeSkyInput) => useHomeSky(p), { initialProps: { ...input, ...over } });

it('waits, then grows out of the waiting place once', () => {
  const { result, rerender } = mount();
  expect(result.current).toMatchObject({ sky: null, waiting: true, grow: true, note: null, hours: [], headline: '' });
  const grows: boolean[] = [];
  const seen = renderHook((p: HomeSkyInput) => {
    const sky = useHomeSky(p);
    if (sky.sky) grows.push(sky.grow);
    return sky;
  }, { initialProps: input });
  seen.rerender({ ...input, weather });
  expect([grows[0], grows[grows.length - 1]]).toEqual([true, false]);
  rerender({ ...input, weather });
  expect(result.current).toMatchObject({ sky: weather, waiting: false, note: null });
});

it('weather that is there from the start just arrives, and so does one with no waiting place', () => {
  expect(mount({ weather }).result.current.grow).toBe(false);
  expect(mount({ hasWaitingPlace: false }).result.current.grow).toBe(false);
});

it('dots the hours of today\'s open timed items', () => {
  expect(mount({ weather }).result.current.hours.map((h) => h.hasItem)).toEqual([false, true]);
});

it('says why there is no weather, and nothing when it is switched off', () => {
  expect(mount({ lat: null }).result.current.note).toBe('noLocation');
  expect(mount({ failed: true }).result.current.note).toBe('unavailable');
  expect(mount({ failed: true, weather }).result.current.note).toBeNull();
  expect(mount({ on: false, weather, lat: null }).result.current).toMatchObject({ sky: null, waiting: false, note: null, hours: [] });
});
