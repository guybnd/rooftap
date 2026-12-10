// The Graphite weather pill growing out of its waiting place (HOUP-764). The
// grow is a layout animation, so it starts when the pill is first drawn; here
// we check its numbers. How it moves is filmed on the emulator.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { GRAPHITE_HEAD } from '@homeup/core';

vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule({ ...stub, useReducedMotion: () => false }, { capitalised: 'chain' });
});

const { ThemeProvider, WeatherPill, weatherPillGrow } = await import('@homeup/ui');

const Sun = () => null;
const at = (targetOriginX: number, targetWidth: number) =>
  ({ targetOriginX, targetWidth, targetOriginY: 0, targetHeight: 38, targetGlobalOriginX: targetOriginX, targetGlobalOriginY: 0, windowWidth: 400, windowHeight: 800 }) as never;

afterEach(cleanup);

describe('WeatherPill grow (HOUP-764)', () => {
  it('starts at the waiting place, right edge where the pill ends, and grows to the laid out pill', () => {
    const W = GRAPHITE_HEAD.weather.waitWidth;
    const a = weatherPillGrow(at(200, 141));
    expect(a.initialValues).toEqual({ originX: 200 + 141 - W, width: W });
    expect((a.initialValues.originX as number) + (a.initialValues.width as number)).toBe(341);
    expect(a.animations).toEqual({ originX: 200, width: 141 });
  });

  it('never starts wider than a pill a narrow screen has shrunk', () => {
    const a = weatherPillGrow(at(250, 90));
    expect(a.initialValues).toEqual({ originX: 250, width: 90 });
  });

  it('keeps the tap and the label whether it grows or not', () => {
    for (const grow of [true, false]) {
      const view = render(
        <ThemeProvider themeId="graphite">
          <WeatherPill Icon={Sun} temp={19} headline="Overcast" label="Cloudy" grow={grow} onToggle={() => {}} />
        </ThemeProvider>
      );
      expect(view.getByLabelText('19 degrees, Cloudy. Overcast')).toBeTruthy();
      view.unmount();
    }
  });
});
