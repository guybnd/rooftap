// A row host (packages/ui row-host.tsx) is measured once per frame for all
// its rows. Each row measured the host and itself, so a group of 30 rows
// measured the host 30 times on mount and again on every re-layout (Pop
// batch 4). Every row still gets its place.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { View } from 'react-native';
import { RowHost, ThemeProvider, useRowPlace, type RowPlace } from '@homeup/ui';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Row({ onPlace }: { onPlace: (p: RowPlace) => void }) {
  const ref = React.useRef<View>(null);
  const place = useRowPlace(ref);
  onPlace(place);
  return <View ref={ref} style={{ height: 40 }} />;
}

describe('a row host with 30 rows', () => {
  it('measures the host once for the whole group, and every row gets its reach', async () => {
    let hostReads = 0;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const host = this.getAttribute('data-testid') === 'row-host';
      if (host) hostReads += 1;
      return { x: host ? 0 : 14, left: host ? 0 : 14, y: 0, top: 0, width: host ? 360 : 332, height: 60, right: host ? 360 : 346, bottom: 60, toJSON: () => ({}) } as DOMRect;
    });
    const places = new Map<number, RowPlace>();
    render(
      <ThemeProvider themeId="pop-day">
        <View>
          <RowHost>
            {Array.from({ length: 30 }, (_, i) => (
              <Row key={i} onPlace={(p) => places.set(i, p)} />
            ))}
          </RowHost>
        </View>
      </ThemeProvider>,
    );
    await act(async () => void (await new Promise((r) => setTimeout(r, 80))));
    expect([...places.values()].every((p) => p.reach?.left === 14 && p.reach?.right === 14)).toBe(true);
    expect(hostReads).toBeLessThanOrEqual(3);
  });
});
