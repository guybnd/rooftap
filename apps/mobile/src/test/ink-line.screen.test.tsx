// HOUP-1047: the ink line as an Android phone gets it (packages/ui lib/ink-line.ts).
// A box with uneven corners wears its line as an outline. Android draws no
// outline on a text field, so a field keeps the plain border: the first build
// of the change lost the line around every search and add field, and only
// screenshots showed it. react-native-web draws both, so a test can tell them
// apart.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ListChecks } from '@homeup/ui/src/icons';
import { POP_LOOKS, type ThemeId } from '@homeup/core';
import { Button, Card, Input, LeadingTile, SectionSearchBar, Text, ThemeProvider } from '@homeup/ui';

vi.mock('../../../../packages/ui/src/lib/ink-line-device', () => ({ OUTLINE_PIXELS_PER_DP: 2.625 }));

afterEach(cleanup);

const draw = (themeId: ThemeId, node: React.ReactNode) => render(<ThemeProvider themeId={themeId}>{node}</ThemeProvider>).container;
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};
const outlined = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('*')].filter((el) => getComputedStyle(el).outlineOffset.startsWith('-'));

describe('the ink line on an Android phone', () => {
  it('is an outline on a card', () => {
    expect(outlined(draw('pop-day', <Card><Text>Milk</Text></Card>))).toHaveLength(1);
  });

  it.each(['pop-day', 'pop-night', 'marker-day'] as ThemeId[])('stays a border on a text field (%s)', (theme) => {
    const root = draw(
      theme,
      <>
        <Input value="" />
        <SectionSearchBar value="" onChange={() => {}} />
      </>,
    );
    const fields = [...root.querySelectorAll('input')];
    expect(fields).toHaveLength(2);
    expect(outlined(root)).toEqual([]);
    for (const field of fields) {
      expect(getComputedStyle(field).borderTopWidth).toBe('2.5px');
      if (theme !== 'marker-day') expect(getComputedStyle(field).borderTopColor).toBe(rgb(POP_LOOKS[theme === 'pop-day' ? 'day' : 'night'].ink));
    }
  });

  it('stays a border on a dashed card', () => {
    expect(outlined(draw('pop-day', <Card className="border-dashed"><Text>Archived</Text></Card>))).toEqual([]);
  });

  it('takes the colour a tile asks for', () => {
    const lines = outlined(draw('marker-day', <LeadingTile sectionId="tasks" Icon={ListChecks} line={{ width: 1.5, color: '#ff0000' }} />));
    expect(lines.map((el) => getComputedStyle(el).outlineColor)).toEqual(['rgb(255, 0, 0)']);
  });

  it('gives a disabled button the cut-out shadow, which nothing shows through', () => {
    const bands = (disabled: boolean) => outlined(draw('marker-day', <Button disabled={disabled}><Text>Save</Text></Button>)).length;
    const on = bands(false);
    cleanup();
    expect(bands(true)).toBe(on - 1);
  });
});
