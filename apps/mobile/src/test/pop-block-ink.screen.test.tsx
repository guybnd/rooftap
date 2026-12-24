// Text on a bright block (HOUP-723, HOUP-724). Under Vapor (Pop night) the
// yellow, mint, pink and cyan blocks letter their text in ink, not the
// night's white: the Now card's eyebrow, title and "2 of 5", and a pulse
// tile's label and value. Off Pop, a white Pop fill scope paints nothing, so
// Graphite's grocery rows stay dark under its light text.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { FolderPlus, ListChecks, ShoppingCart } from '@homeup/ui/src/icons';
import { POP_LOOKS, type ThemeId } from '@homeup/core';
import { Button, CommentLine, LeadingTile, ListGroup, ListItem, ListItemContent, ListItemTitle, NowCard, PopFillScope, PopKeywordMark, PopOnBlock, PortalChipRow, PulseTile, SegmentedControl, Text, setPopKeywordGlyph, ThemeProvider, usePopBoxFill } from '@homeup/ui';

// Icons draw a mark carrying the colour they were given, so a test can read it.
vi.mock('lucide-react-native', async () => {
  const { stubModule } = await import('./stub-module');
  const icon = (name: string) =>
    function Icon({ color }: { color?: string }) {
      return <i data-icon={name} data-color={color ?? ''} />;
    };
  return stubModule({ ChevronDown: icon('ChevronDown'), FolderPlus: icon('FolderPlus'), ShoppingCart: icon('ShoppingCart') });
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

  it('a muted icon on a quiet button takes the soft ink of its label', () => {
    const r = inTheme(
      'pop-night',
      <Button variant="outline">
        <FolderPlus size={14} className="text-muted-foreground" />
        <Text className="text-muted-foreground">New folder</Text>
      </Button>,
    );
    expect(colorOf(r.getByText('New folder'))).toBe(SOFT);
    expect(r.container.querySelector('[data-icon=FolderPlus]')?.getAttribute('data-color')).toBe(POP_LOOKS.night.inkSoft);
  });

  it('a button that is off letters its own Text and icon in the pale line colour, not ink on the dark ground', () => {
    const r = inTheme(
      'pop-night',
      <Button disabled>
        <FolderPlus size={14} className="text-primary-foreground" />
        <Text className="text-primary-foreground">Invite</Text>
      </Button>,
    );
    expect(colorOf(r.getByText('Invite'))).toBe(rgb(POP_LOOKS.night.line));
    expect(r.container.querySelector('[data-icon=FolderPlus]')?.getAttribute('data-color')).toBe(POP_LOOKS.night.line);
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

  // HOUP-1187: the tooth after a to-do's title was light blue on pink, the people icon on the Person tab pale on cyan.
  it('the picture after a row title is ink on a block, and the page colour off one', () => {
    setPopKeywordGlyph(() => ShoppingCart);
    const mark = (node: React.ReactNode) => {
      const r = inTheme('pop-night', node);
      const colour = r.container.querySelector('[data-icon=ShoppingCart]')?.getAttribute('data-color');
      cleanup();
      return colour;
    };
    expect(mark(<PopOnBlock look={POP_LOOKS.night}><PopKeywordMark text="Dentist" /></PopOnBlock>)).toBe(POP_LOOKS.night.ink);
    expect(mark(<PopKeywordMark text="Dentist" />)).not.toBe(POP_LOOKS.night.ink);
  });

  it('an icon a caller hands to a pick-one bar takes the soft ink of a muted one', () => {
    const icon = <FolderPlus size={13} className="text-muted-foreground" />;
    const r = inTheme('pop-night', <SegmentedControl value="date" onChange={() => {}} options={[{ value: 'date', label: 'Date' }, { value: 'person', label: 'Person', icon }]} />);
    expect(r.container.querySelector('[data-icon=FolderPlus]')?.getAttribute('data-color')).toBe(POP_LOOKS.night.inkSoft);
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

  it('a chip or a comment line on a block has a fill of its own, so its words are not ink (HOUP-1155)', () => {
    const noop = () => {};
    const r = inTheme(
      'pop-night',
      <PopOnBlock look={POP_LOOKS.night}>
        <Text>Trip</Text>
        <PortalChipRow rowId="trip" chips={[{ key: 'checklist', label: <Text className="text-muted-foreground">Checklist 0/5</Text>, onOpen: noop }]} />
        <CommentLine name="Noa" text="Monday works" more={3} unread={false} onOpen={noop} />
        <CommentLine name="Dana" text="On it" more={0} unread onOpen={noop} />
      </PopOnBlock>,
    );
    expect(colorOf(r.getByText('Trip'))).toBe(INK);
    for (const words of ['Checklist 0/5', '+3', 'Noa:', 'Dana:']) expect(r.getByText(words).style.color, words).toBe('');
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
