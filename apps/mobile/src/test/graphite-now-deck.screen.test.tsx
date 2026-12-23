// Graphite's Now deck (HOUP-686, mock phone.js layDeck / advanceNow /
// wireSwipe). Springs jump to their end here, so these tests cover what the
// deck decides: which cards are drawn and in what order, the swipe's go and
// no-go, the queue wrapping round, and a finish running once. The moves are
// filmed against the mock.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { ListChecks } from '@homeup/ui/src/icons';
import { GRAPHITE_DECK, graphiteDeckPlace } from '@homeup/core';
import { stubModule } from './stub-module';

type Made = Record<string, (event: unknown, success?: boolean) => void>;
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
            // Where the pan starts: the deck's swipe starts at GRAPHITE_DECK.startPx, the slide track sooner.
            if (key === 'activeOffsetX') (made as Record<string, unknown>).startsAt = args[0];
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

beforeEach(() => {
  pans.length = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function queue(n: number, onComplete?: (id: string) => void): Item[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `i${i}`,
    sectionId: 'tasks',
    Icon: ListChecks,
    eyebrow: i === 0 ? 'Now' : 'Next up',
    title: `Item ${i}`,
    meta: <Text>{`meta ${i}`}</Text>,
    onOpen: () => {},
    onComplete: () => onComplete?.(`i${i}`),
  }));
}

function Deck({ n = 4, onDone }: { n?: number; onDone?: (id: string) => void }) {
  const [gone, setGone] = React.useState<string[]>([]);
  const items = queue(n, (id) => {
    onDone?.(id);
    setGone((was) => [...was, id]);
  }).filter((item) => !gone.includes(item.id));
  return (
    <ThemeProvider themeId="graphite">
      <NowCardPager items={items} gap={14} />
    </ThemeProvider>
  );
}

const top = (): HTMLElement => {
  const el = document.querySelector('[data-testid="now-card-deck-top"]');
  expect(el).not.toBeNull();
  return el as HTMLElement;
};
/** The top card's pans: its head's (the swipe) first, its slide track's last. */
const topPans = () => [...top().querySelectorAll('[data-pan]')].map((el) => pans[Number((el as HTMLElement).dataset.pan)]);

/** The deck's own swipe, known by where it starts (the slide track starts sooner). The newest is the top card's. */
const headPan = () => {
  for (let i = pans.length - 1; i >= 0; i--) {
    const starts = (pans[i] as Record<string, unknown>).startsAt as number[] | undefined;
    if (starts?.[1] === GRAPHITE_DECK.startPx && pans[i].onEnd) return pans[i];
  }
  return undefined;
};

const swipe = async (dx: number, velocityX = 0) => {
  const head = headPan()!;
  expect(head?.onEnd).toBeTypeOf('function');
  await act(async () => {
    head.onUpdate?.({ translationX: dx, velocityX });
    head.onEnd({ translationX: dx, velocityX });
  });
};

describe("Graphite's Now deck (HOUP-686)", () => {
  it("places the back cards as the mock: 0.94 and 0.88, 20 px apart, 0.12 shade a step", () => {
    expect(graphiteDeckPlace(1)).toEqual({ scale: 0.94, y: 20, shade: 0.12 });
    expect(graphiteDeckPlace(2)).toEqual({ scale: 0.88, y: 40, shade: 0.24 });
    expect(graphiteDeckPlace(3)).toEqual({ scale: 0.88 * 0.96, y: 48, shade: 1 });
  });

  it('draws the top card with the next ones under it, the top one on top', () => {
    const r = render(<Deck n={4} />);
    expect(top().textContent).toContain('Item 0');
    expect(r.container.textContent).toContain('Item 1');
    expect(r.container.textContent).toContain('Item 2');
  });

  it('sends the top card away past 110 px, and the queue wraps round', async () => {
    render(<Deck n={3} />);
    await swipe(-(GRAPHITE_DECK.goPx + 1));
    expect(top().textContent).toContain('Item 1');
    await swipe(GRAPHITE_DECK.goPx + 1);
    await swipe(GRAPHITE_DECK.goPx + 1);
    expect(top().textContent).toContain('Item 0');
  });

  it('keeps the card on a short slow swipe, and takes a fast one', async () => {
    render(<Deck n={3} />);
    await swipe(80, 300);
    expect(top().textContent).toContain('Item 0');
    await swipe(40, GRAPHITE_DECK.goPxS + 50);
    expect(top().textContent).toContain('Item 1');
  });

  it('finishes the top item once, and the next one comes up', async () => {
    const done: string[] = [];
    render(<Deck n={3} onDone={(id) => done.push(id)} />);
    const slide = topPans().at(-1)!;
    await act(async () => {
      slide.onEnd({ translationX: 0, velocityX: 0 }, true);
    });
    act(() => void vi.advanceTimersByTime(4000));
    expect(done).toEqual(['i0']);
    expect(top().textContent).toContain('Item 1');
  });

  it('does not finish the item when the system takes the touch away at the end of the slide (HOUP-1163)', async () => {
    const done: string[] = [];
    render(<Deck n={3} onDone={(id) => done.push(id)} />);
    await act(async () => {
      topPans().at(-1)!.onEnd({ translationX: 0, velocityX: 0 }, false);
    });
    act(() => void vi.advanceTimersByTime(4000));
    expect(done).toEqual([]);
    expect(top().textContent).toContain('Item 0');
  });

  it('takes an undone item back as a live top card, not a leaving one', async () => {
    const all = queue(3);
    const view = (items: Item[]) => (
      <ThemeProvider themeId="graphite">
        <NowCardPager items={items} gap={14} />
      </ThemeProvider>
    );
    const r = render(view(all));
    const slide = topPans().at(-1)!;
    await act(async () => {
      slide.onEnd({ translationX: 0, velocityX: 0 }, true);
    });
    act(() => void vi.advanceTimersByTime(800));
    r.rerender(view(all.slice(1)));
    expect(top().textContent).toContain('Item 1');
    r.rerender(view(all));
    // Back on top, and it takes the swipe again.
    expect(top().textContent).toContain('Item 0');
    await swipe(-(GRAPHITE_DECK.goPx + 1));
    expect(top().textContent).toContain('Item 1');
  });

  it('still finishes once when Home makes new item objects during the fling (review of PR 886)', async () => {
    const done: string[] = [];
    const view = () => (
      <ThemeProvider themeId="graphite">
        <NowCardPager items={queue(3, (id) => done.push(id))} gap={14} />
      </ThemeProvider>
    );
    const r = render(view());
    const slide = topPans().at(-1)!;
    await act(async () => {
      slide.onEnd({ translationX: 0, velocityX: 0 }, true);
    });
    // A Home render (the minute clock, a sync) mid-fling: every item is a new object.
    r.rerender(view());
    act(() => void vi.advanceTimersByTime(800));
    r.rerender(view());
    act(() => void vi.advanceTimersByTime(4000));
    expect(done).toEqual(['i0']);
  });

  it('is one card with no swipe when the queue has one item, and nothing when empty', () => {
    const one = render(<Deck n={1} />);
    expect(one.container.textContent).toContain('Item 0');
    // No other card to turn to: the head has no swipe.
    expect(headPan()).toBeUndefined();
    cleanup();
    const none = render(<Deck n={0} />);
    expect(none.container.textContent).toBe('');
  });
});
