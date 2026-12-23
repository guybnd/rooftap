// Pop's big card as a stack (Hearth 8.2, Guy's picks "stack" and "stamp"):
// the real NowCardPager on react-native-web. Springs jump to their end here
// and the flick itself is checked in a browser, so these tests cover what
// React drives: which cards are drawn, the Done stamp, when the item is
// finished, the card leaving, the strip, and the empty queue.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ListChecks } from '@homeup/ui/src/icons';
import { POP_CARD_LEAVE_MS, createNowCardLink, type NowCardLink } from '@homeup/core';
import { stubModule } from './stub-module';

// The gesture handler is stubbed for every screen test, which leaves a
// gesture's own callbacks unreachable. Here they are recorded instead, so a
// test can land the card's slide the way a finger does.
type Made = Record<string, (event: unknown, success?: boolean) => void> & { cfg?: Record<string, unknown[]> };
/** Every pan made, by a number its detector writes on the page (`data-pan`), so a test can find a card's own. */
const pans: Made[] = [];
vi.mock('react-native-gesture-handler', async () => {
  const { View } = await import('react-native');
  const build = (seen?: Made[]) => {
    const made: Made = {};
    const proxy: Record<string, unknown> = new Proxy(
      {},
      {
        get(_t, key: string) {
          if (key === 'panId') return seen ? seen.indexOf(made) : -1;
          return (...args: unknown[]) => {
            made.cfg = { ...made.cfg, [key]: args };
            if (key.startsWith('on') && typeof args[0] === 'function') {
              made[key] = args[0] as (event: unknown, success?: boolean) => void;
              if (seen && !seen.includes(made)) seen.push(made);
            }
            return proxy;
          };
        },
      }
    );
    return proxy;
  };
  return stubModule(
    {
      GestureHandlerRootView: View,
      GestureDetector: ({ gesture, children }: { gesture?: { panId?: number }; children: React.ReactNode }) => {
        const id = gesture?.panId ?? -1;
        return id >= 0 ? <div data-pan={id} style={{ display: 'contents' }}>{children}</div> : <>{children}</>;
      },
      Gesture: { Pan: () => build(pans), Tap: () => build(), LongPress: () => build(), Native: () => build(), Race: () => build(), Simultaneous: () => build(), Exclusive: () => build() },
    },
    { capitalised: 'chain' }
  );
});

const { NowCardPager, Text, ThemeProvider } = await import('@homeup/ui');
type Item = React.ComponentProps<typeof NowCardPager>['items'][number];

afterEach(cleanup);
beforeEach(() => {
  pans.length = 0;
});

const SECTIONS = ['tasks', 'groceries', 'calendar', 'costs'];

function queue(n: number, onComplete?: (id: string) => void): Item[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `i${i}`,
    sectionId: SECTIONS[i % SECTIONS.length],
    Icon: ListChecks,
    eyebrow: i === 0 ? 'Now' : 'Next up',
    title: `Item ${i}`,
    meta: <Text>{`meta ${i}`}</Text>,
    onOpen: () => {},
    onComplete: () => onComplete?.(`i${i}`),
  }));
}

/** Home as it mounts the pager: the queue is state, so finishing an item takes it out. */
function Stack({ n = 4, onDone, themeId = 'pop-day' as const, link }: { n?: number; onDone?: (id: string) => void; themeId?: 'pop-day' | 'pop-night'; link?: NowCardLink<never> }) {
  const [gone, setGone] = React.useState<string[]>([]);
  const items = queue(n, (id) => {
    onDone?.(id);
    setGone((was) => [...was, id]);
  }).filter((item) => !gone.includes(item.id));
  return (
    <ThemeProvider themeId={themeId}>
      <NowCardPager items={items} gap={14} link={link as never} />
    </ThemeProvider>
  );
}

/**
 * Still motion makes every step of the move a timer of 0 ms, but each step
 * sets the next one, so a move takes a few turns of the loop.
 */
const settle = async (turns = 1) => {
  for (let i = 0; i < turns; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
};
/** Flushes until the page says what the test waits for, or gives up. */
const until = async (holds: () => boolean) => {
  for (let i = 0; i < 20 && !holds(); i++) await settle();
  return holds();
};

/** The top card: the three cards change places as the stack steps, so it is found by its name, not by where it is drawn. */
const topCard = (): HTMLElement => {
  const top = document.querySelector('[data-testid="now-card-top"]');
  expect(top).not.toBeNull();
  return top as HTMLElement;
};

/**
 * The top card's slide, landed. Its track's pan is the last one in the card,
 * and with no layout its travel is 0, so letting go at 0 is letting go at the
 * end.
 */
const finish = async () => {
  const tracks = topCard().querySelectorAll('[data-pan]');
  const slide = pans[Number((tracks[tracks.length - 1] as HTMLElement | undefined)?.dataset.pan ?? -1)];
  expect(slide?.onEnd).toBeTypeOf('function');
  await act(async () => {
    slide.onEnd({ translationX: 0, velocityX: 0 }, true);
  });
};

/** The stack's own pan on a card's head (every card has one; they all move the stack). */
const headPan = (): Made => {
  const pan = pans.find((p) => JSON.stringify(p.cfg?.activeOffsetX) === '[[-12,12]]' && JSON.stringify(p.cfg?.failOffsetY) === '[[-12,12]]');
  expect(pan?.onEnd).toBeTypeOf('function');
  return pan as Made;
};
/** A finger flick on the head: -1 toward the next card, 1 back to the card before. */
const flickWith = (pan: Made, dir: -1 | 1) => {
  pan.onStart?.({});
  pan.onUpdate?.({ translationX: 100 * dir });
  pan.onEnd?.({ translationX: 100 * dir, velocityX: 1000 * dir });
  pan.onFinalize?.({}, true);
};

/** A tap on a Pressable: react-native-web turns a click into one. */
const press = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

describe('the big card as a stack', () => {
  it('mounts every card of the queue, with the first one on top', () => {
    const r = render(<Stack n={4} />);
    // Every card is there, so the stack can move through them on the UI thread with no React in between.
    for (let i = 0; i < 4; i++) expect(r.container.textContent).toContain(`Item ${i}`);
    // Only the top card is in reach: the rest are hidden from a screen reader.
    expect(topCard().textContent).toContain('Item 0');
    expect(topCard().textContent).not.toContain('Item 1');
    expect(r.container.querySelectorAll('[data-testid="now-card-top"]')).toHaveLength(1);
  });

  it('takes a second flick at once, with no wait for the first to settle (Guy, Dec 21)', async () => {
    render(<Stack n={4} />);
    const pan = headPan();
    // Two flicks back to back on the same pan, as fast as a finger: the stack never refuses the second.
    await act(async () => {
      flickWith(pan, -1);
      flickWith(pan, -1);
    });
    await settle();
    expect(topCard().textContent).toContain('Item 2');
  });

  it('pulls the card before back on top, also round the end of the queue', async () => {
    render(<Stack n={4} />);
    await act(async () => {
      flickWith(headPan(), 1);
    });
    await settle();
    expect(topCard().textContent).toContain('Item 3');
  });

  it('is one card with nothing under it, and nothing at all when the queue is empty', () => {
    const one = render(<Stack n={1} />);
    expect(one.container.textContent).toContain('Item 0');
    expect(one.container.textContent).not.toContain('Item 1');
    cleanup();
    const none = render(<Stack n={0} />);
    expect(none.container.textContent).toBe('');
  });

  it('finishes the item as the stamp hits, then leaves and brings the next card up', async () => {
    const done: string[] = [];
    const r = render(<Stack n={3} onDone={(id) => done.push(id)} />);
    await finish();
    // The stamp landed, so the item is finished: Home's count rolls with the hit.
    expect(done).toEqual(['i0']);
    expect(r.container.textContent).toContain('Done');
    // The card is still drawn while it is stamped and peels off.
    expect(r.container.textContent).toContain('Item 0');
    await until(() => !r.container.textContent?.includes('Item 0'));
    expect(r.container.textContent).not.toContain('Item 0');
    expect(r.container.textContent).toContain('Item 1');
  });

  it('finishes the last card and leaves nothing behind', async () => {
    const done: string[] = [];
    const r = render(<Stack n={1} onDone={(id) => done.push(id)} />);
    await finish();
    expect(done).toEqual(['i0']);
    expect(r.container.textContent).toContain('Done');
    await until(() => r.container.textContent === '');
    expect(r.container.textContent).toBe('');
  });

  it('finishes an item once, even when Home goes away as the card leaves', async () => {
    const done: string[] = [];
    const r = render(<Stack n={2} onDone={(id) => done.push(id)} />);
    await finish();
    r.unmount();
    await settle(3);
    expect(done).toEqual(['i0']);
  });

  it('says where the card is in the queue, and a tap on the strip goes to that card', async () => {
    const r = render(<Stack n={4} />);
    const strip = topCard().querySelector('[aria-label="Up next"]') as HTMLElement;
    expect(strip).toBeDefined();
    // One segment per card in the queue.
    expect(strip.children).toHaveLength(4);
    await press(strip.children[2]);
    // Two cards on: the third is on top.
    expect(await until(() => !!topCard().textContent?.includes('Item 2'))).toBe(true);
    expect(r.container.textContent).toContain('Item 0');
  });

  it('tells the today bar where it is, also while a finished card leaves (HOUP-932)', async () => {
    const link = createNowCardLink<never>();
    const r = render(<Stack n={3} link={link} />);
    // Whole turns of the queue round the top card, so the mark rides a run of flicks or a drag along the bar.
    const at = (rank: number) => link.get()!.ids[rank - link.get()!.rank0];
    expect(link.get()?.rank0).toBe(-3);
    expect([at(-1), at(0), at(1), at(2), at(3)]).toEqual(['i2', 'i0', 'i1', 'i2', 'i0']);
    expect(link.get()?.queue).toEqual(['i0', 'i1', 'i2']);
    expect(link.get()?.steer).toBeDefined();
    expect(link.get()?.pos).toBeDefined();
    await finish();
    // The finished card stays on top while it leaves, the queue under it.
    expect(link.get()?.ids).toEqual([null, 'i0', 'i1', 'i2', 'i1']);
    await until(() => !r.container.textContent?.includes('Item 0'));
    // Landed on the next card, on the rank after the finished one.
    expect([at(0), at(1), at(2)]).toEqual(['i2', 'i1', 'i2']);
    r.unmount();
    expect(link.get()).toBeNull();
  });

  it('draws at night too', () => {
    const r = render(<Stack n={3} themeId="pop-night" />);
    expect(r.container.textContent).toContain('Item 0');
  });

  it('gives Home a wait that covers the stamp and the whole leave', () => {
    // Home holds All clear until the card has been stamped and has flown off.
    expect(POP_CARD_LEAVE_MS).toBeGreaterThan(800);
  });
});
