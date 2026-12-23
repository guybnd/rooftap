// Text on a bright block (HOUP-723, HOUP-724). Under Vapor (Pop night) the
// yellow, mint, pink and cyan blocks letter their text in ink, not the
// night's white: the Now card's eyebrow, title and "2 of 5", and a pulse
// tile's label and value. Off Pop, a white Pop fill scope paints nothing, so
// Graphite's grocery rows stay dark under its light text.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ListChecks, ShoppingCart } from '@homeup/ui/src/icons';
import { POP_LOOKS, type ThemeId } from '@homeup/core';
import { LeadingTile, ListGroup, ListItem, ListItemContent, ListItemTitle, NowCard, PopFillScope, PulseTile, Text, ThemeProvider, usePopBoxFill } from '@homeup/ui';

// Icons draw a mark carrying the colour they were given, so a test can read it.
vi.mock('lucide-react-native', async () => {
  const { stubModule } = await import('./stub-module');
  const icon = (name: string) =>
    function Icon({ color }: { color?: string }) {
      return <i data-icon={name} data-color={color ?? ''} />;
    };
  return stubModule({ ChevronDown: icon('ChevronDown'), ShoppingCart: icon('ShoppingCart') });
});

afterEach(cleanup);

function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
const INK = rgb(POP_LOOKS.night.ink);
const SOFT = rgb(POP_LOOKS.night.inkSoft);

function inTheme(themeId: ThemeId, node: React.ReactNode) {
  return render(<ThemeProvider themeId={themeId}>{node}</ThemeProvider>);
}
const colorOf = (el: HTMLElement) => getComputedStyle(el).color;

describe('Vapor: text on a bright block is ink', () => {
  it('the Now card letters its eyebrow, title and checklist count in ink', () => {
    const r = inTheme(
      'pop-night',
      <NowCard sectionId="tasks" Icon={ListChecks} eyebrow="Overdue" eyebrowTone="danger" title="Visa stuff" progress={{ done: 2, total: 5 }} />,
    );
    expect(colorOf(r.getByText('Visa stuff'))).toBe(INK);
    expect(colorOf(r.getByText('Overdue'))).toBe(INK);
    expect(colorOf(r.getByText('2 of 5'))).toBe(SOFT);
  });

  it('a pulse tile letters its label in soft ink and its value in ink', () => {
    const r = inTheme('pop-night', <PulseTile label="Budget" section="costs" value="$1,340" />);
    expect(colorOf(r.getByText('Budget'))).toBe(SOFT);
    expect(colorOf(r.getByText('$1,340'))).toBe(INK);
  });

  it('its icons take soft ink too: the fold chevron and the tile glyph', () => {
    const r = inTheme(
      'pop-night',
      <>
        <NowCard sectionId="tasks" Icon={ListChecks} eyebrow="Due" title="Visa stuff" body={<Text>items</Text>} />
        <PulseTile label="Groceries" section="groceries" Icon={ShoppingCart} value="9 to buy" />
      </>,
    );
    const colour = (name: string) => r.container.querySelector(`[data-icon="${name}"]`)?.getAttribute('data-color');
    expect(colour('ChevronDown')).toBe(POP_LOOKS.night.inkSoft);
    expect(colour('ShoppingCart')).toBe(POP_LOOKS.night.inkSoft);
  });

  it('a one-section row group (Home\'s Tonight card) letters its row title in ink', () => {
    const r = inTheme(
      'pop-night',
      <ListGroup sectionId="recipes">
        <ListItem>
          <LeadingTile sectionId="recipes" Icon={ListChecks} />
          <ListItemContent>
            <ListItemTitle>Steak and potatoes</ListItemTitle>
          </ListItemContent>
        </ListItem>
      </ListGroup>,
    );
    expect(colorOf(r.getByText('Steak and potatoes'))).toBe(INK);
  });

  it('by day no block ink is set: the text keeps its theme colours', () => {
    const r = inTheme('pop-day', <PulseTile label="Budget" section="costs" value="$1,340" />);
    expect(r.getByText('Budget').style.color).toBe('');
    expect(r.getByText('$1,340').style.color).toBe('');
  });
});

function FillProbe() {
  return <Text>{`fill:${usePopBoxFill() ?? 'none'}`}</Text>;
}

describe('a Pop fill scope', () => {
  it('gives rows a white fill under Pop', () => {
    const r = inTheme('pop-day', <PopFillScope fill="#FFFFFF" bright={false}><FillProbe /></PopFillScope>);
    expect(r.getByText('fill:#FFFFFF')).toBeTruthy();
  });

  it('paints nothing under Graphite, so a sliding row is not white under light text', () => {
    const r = inTheme('graphite', <PopFillScope fill="#FFFFFF" bright={false}><FillProbe /></PopFillScope>);
    expect(r.getByText('fill:none')).toBeTruthy();
  });
});
