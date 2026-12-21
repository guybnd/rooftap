// A sketch box (packages/ui theme/sketch.tsx) re-renders only when its look
// changes. A Pop row sticker never reads its tiles' hues, so a tile that
// registers there must not redraw the row, and a re-render with the same
// inputs hands down the same style object, so the row frame context under it
// stays still (Pop batch 4). A box that does read its hues still takes the
// tile's colour.
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { View } from 'react-native';
import { ThemeProvider, useRegisterSketchHue, useSketchBox } from '@homeup/ui';
import type { SectionHue, ThemeId } from '@homeup/core';

afterEach(cleanup);

function Tile({ hue }: { hue: SectionHue }) {
  useRegisterSketchHue(hue);
  return null;
}

function Box({ rowSticker, onRender, tiles, tick }: { rowSticker?: boolean; onRender: (style: unknown) => void; tiles: SectionHue[]; tick?: number }) {
  const { style, Group } = useSketchBox({ rowSticker });
  onRender(style);
  return (
    <View style={style} data-tick={tick}>
      <Group>
        {tiles.map((h, i) => (
          <Tile key={i} hue={h} />
        ))}
      </Group>
    </View>
  );
}

function mount(node: React.ReactElement, themeId: ThemeId = 'pop-day') {
  return render(<ThemeProvider themeId={themeId}>{node}</ThemeProvider>);
}

describe('a sketch box', () => {
  it('a Pop row sticker renders once while its tiles register', () => {
    const styles: unknown[] = [];
    mount(<Box rowSticker tiles={['coral', 'sky', 'teal'] as SectionHue[]} onRender={(s) => styles.push(s)} />);
    expect(styles).toHaveLength(1);
  });

  it('hands down the same style object on a re-render with the same inputs', () => {
    const styles: unknown[] = [];
    const tiles = ['coral'] as SectionHue[];
    const r = mount(<Box rowSticker tiles={tiles} tick={1} onRender={(s) => styles.push(s)} />);
    r.rerender(
      <ThemeProvider themeId="pop-day">
        <Box rowSticker tiles={tiles} tick={2} onRender={(s) => styles.push(s)} />
      </ThemeProvider>,
    );
    expect(styles.length).toBeGreaterThan(1);
    expect(styles[styles.length - 1]).toBe(styles[0]);
  });

  it('a card that wears its one tile still takes the tile colour', () => {
    const styles: Array<Record<string, unknown> | undefined> = [];
    mount(<Box tiles={['coral'] as SectionHue[]} onRender={(s) => styles.push(s as Record<string, unknown> | undefined)} />);
    const first = styles[0]!;
    const last = styles[styles.length - 1]!;
    expect(last.backgroundColor).not.toBe(first.backgroundColor);
  });
});
