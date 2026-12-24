// HOUP-1129 and HOUP-1130: the sums behind dragging a file into a folder.
import { describe, expect, it } from 'vitest';
import type { DocumentFolder } from '../../types';
import { carryStep, dockFit, dockFolders, dockGrow, dockNameShows, dockOrder, dockPlaces, dockRoll, dockRollMost, dropPlaceAt, edgeScroll, flightAt, flightBackMs, foldersSeen, FOLDER_CARRY, FOLDER_DOCK, FOLDER_FLIGHT, gulpAt, paperLook, planFlight, trail, type CarryFrame, type CarryPose } from './folder-drag';

const screen = { width: 392, height: 800 };
const rest: CarryPose = { x: 196, y: 400, scale: 1, lean: 0 };
const frame = (over: Partial<CarryFrame> = {}): CarryFrame => ({ finger: { x: 196, y: 400 }, speed: 0, lift: 1, mouse: false, docked: false, over: false, screen, dtMs: 16, ...over });

const settle = (index: number, over: Partial<CarryFrame>) => {
  let card = rest;
  for (let i = 0; i < 200; i += 1) card = carryStep(card, index, frame(over));
  return card;
};

describe('trail', () => {
  it('moves the same in a second at 60 and at 120 frames', () => {
    const run = (dt: number) => {
      let v = 0;
      for (let t = 0; t < 96; t += dt) v = trail(v, 100, dt, 24);
      return v;
    };
    expect(run(16)).toBeCloseTo(run(8), 6);
  });
});

describe('the carried card', () => {
  it('rests above a finger, and beside a mouse', () => {
    expect(settle(0, {})).toMatchObject({ x: expect.closeTo(196, 1), y: expect.closeTo(362, 1), lean: expect.closeTo(-1.2, 1) });
    expect(settle(0, { mouse: true })).toMatchObject({ x: expect.closeTo(292, 1), y: expect.closeTo(434, 1) });
  });

  it('trails further down the pile', () => {
    const go = (i: number) => carryStep(rest, i, frame({ finger: { x: 196, y: 700 } })).y;
    expect(go(0)).toBeGreaterThan(go(1));
    expect(go(1)).toBeGreaterThan(go(2));
  });

  it('gives way at the sides, clears the dock, and draws back over a folder', () => {
    expect(settle(0, { finger: { x: 392, y: 400 } }).x).toBeCloseTo(288 * 0.8 + 392 * 0.2, 1);
    expect(settle(0, { finger: { x: 196, y: 780 }, docked: true }).y).toBeCloseTo(screen.height - FOLDER_CARRY.dockClear, 1);
    expect(settle(0, { over: true }).scale).toBeCloseTo(1.03 * 0.74, 2);
  });

  it('leans with its speed, never past the limit', () => {
    expect(settle(0, { speed: 0.5 }).lean).toBeCloseTo(3.3, 1);
    expect(settle(0, { speed: 40 }).lean).toBeCloseTo(10.8, 1);
  });
});

describe('the dock', () => {
  it('rolls only at its sides, faster nearer the edge', () => {
    expect(dockRoll({ x: 196, y: 780 }, screen, 16)).toBe(0);
    expect(dockRoll({ x: 392, y: 400 }, screen, 16)).toBe(0);
    expect(dockRoll({ x: 392, y: 780 }, screen, 16)).toBeCloseTo(0.62 * 16);
    expect(dockRoll({ x: 37, y: 780 }, screen, 16)).toBeCloseTo(-0.31 * 16);
  });

  it('grows the icon under the thumb', () => {
    expect(dockGrow(100, { x: 100, y: 780 }, 800)).toBe(1);
    expect(dockGrow(144, { x: 100, y: 780 }, 800)).toBeCloseTo(0.5);
    expect(dockGrow(100, { x: 100, y: 500 }, 800)).toBe(0);
  });

  describe('the names under its icons', () => {
    const phone = { width: 392, height: 800 };
    /** Which of the names show, for a thumb `along` the way from the first icon to the second, `up` from the foot of the phone. */
    const shown = (names: number[], along: number, up: number, inner = false) => {
      const ids = names.map(String).map((n, i) => `${i}${n}`);
      const middles = dockPlaces(ids, phone, { rolled: 0, inner, lift: 0 }).map((p) => p.x + p.w / 2);
      const step = dockFit(ids.length, phone.width, inner).gap + FOLDER_DOCK.item.width;
      expect(middles[1] - middles[0]).toBeCloseTo(step);
      const finger = { x: middles[0] + along * step, y: phone.height - up };
      const grown = middles.map((m) => dockGrow(m, finger, phone.height));
      return names.map((_, i) => dockNameShows(i, grown, names, step));
    };

    it('all show at rest, with the longest names there are', () => {
      expect(shown([51, 55, 51], 0.5, 400)).toEqual([true, true, true]);
    });

    it('keep one of two long ones while the thumb is between them, from the way up to the dock on', () => {
      expect(shown([51, 51], 0.4, 100)).toEqual([true, false]);
      expect(shown([51, 51], 0.6, 100)).toEqual([false, true]);
      expect(shown([51, 51], 0.5, 100)).toEqual([true, false]);
      expect(shown([51, 51], 0.45, 160)).toEqual([true, false]);
    });

    it('keep a long one whose neighbour is hidden itself', () => {
      expect(shown([51, 51, 51], 1.9, 100)).toEqual([true, false, true]);
      expect(shown([51, 51, 51], 1, 170)).toEqual([false, true, false]);
    });

    it('all show where the design shows them: Car beside Invoices, on it and between the two', () => {
      expect(shown([42, 20, 30], 0, 100)).toEqual([true, true, true]);
      expect(shown([42, 20, 30], 0.5, 100)).toEqual([true, true, true]);
    });

    it('all show in an open folder, whose icons stand further apart', () => {
      expect(shown([46, 46], 0.5, 100, true)).toEqual([true, true]);
    });
  });

  it('leads with the folder that suits the file', () => {
    const folders = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(dockOrder(folders, 'c').map((f) => f.id)).toEqual(['c', 'a', 'b']);
    expect(dockOrder(folders, 'gone').map((f) => f.id)).toEqual(['a', 'b', 'c']);
    expect(dockOrder(folders, null)).not.toBe(folders);
  });

  it('is needed when the folders are above or below the screen', () => {
    expect(foldersSeen({ x: 0, y: 200, w: 392, h: 300 }, 800)).toBe(true);
    expect(foldersSeen({ x: 0, y: -400, w: 392, h: 300 }, 800)).toBe(false);
    expect(foldersSeen({ x: 0, y: 900, w: 392, h: 300 }, 800)).toBe(false);
    expect(foldersSeen(null, 800)).toBe(false);
  });
});

describe('the place under the finger', () => {
  const folders = [{ id: 'car', x: 14, y: 100, w: 176, h: 57 }];
  const dock = [
    { id: 'home', x: 20, y: 740, w: 51, h: 60 },
    { id: 'tax', x: 78, y: 740, w: 51, h: 60 },
  ];
  it('finds a folder on the page, a little past its edge', () => {
    expect(dropPlaceAt({ x: 100, y: 120 }, { folders }, 800)).toBe('car');
    expect(dropPlaceAt({ x: 100, y: 97 }, { folders }, 800)).toBe('car');
    expect(dropPlaceAt({ x: 100, y: 300 }, { folders }, 800)).toBeNull();
  });
  it('takes the nearest dock icon, from above it too', () => {
    expect(dropPlaceAt({ x: 70, y: 700 }, { folders, dock }, 800)).toBe('home');
    expect(dropPlaceAt({ x: 80, y: 700 }, { folders, dock }, 800)).toBe('tax');
  });
  it('never reaches a folder behind the dock', () => {
    const behind = [{ id: 'car', x: 200, y: 720, w: 176, h: 57 }];
    expect(dropPlaceAt({ x: 300, y: 740 }, { folders: behind, dock }, 800)).toBeNull();
    expect(dropPlaceAt({ x: 300, y: 740 }, { folders: behind }, 800)).toBe('car');
  });
  it('puts a drop place before everything', () => {
    expect(dropPlaceAt({ x: 100, y: 120 }, { places: [{ id: 'share', x: 0, y: 60, w: 392, h: 80 }], folders }, 800)).toBe('share');
  });
});

describe('the page under a held card', () => {
  it('scrolls near its top and bottom, and never past full speed', () => {
    expect(edgeScroll(400, 800, 16)).toBe(0);
    expect(edgeScroll(55, 800, 16)).toBeCloseTo(-0.475 * 16);
    expect(edgeScroll(-200, 800, 16)).toBeCloseTo(-0.95 * 16);
    expect(edgeScroll(800, 800, 16)).toBeCloseTo(0.95 * 16);
  });
});

describe('the flight into a folder', () => {
  const folder = { x: 40, y: 100, w: 38, h: 31 };
  const plan = planFlight({ x: 196, y: 500, scale: 0.76, lean: 5 }, folder);
  it('starts at the card and ends at the folder as paper', () => {
    expect(flightAt(plan, 0)).toMatchObject({ x: 196, y: 500, scale: 0.76, lean: 5, paper: 0 });
    expect(flightAt(plan, 1)).toMatchObject({ x: 59, scale: 1, paper: 1 });
    expect(flightAt(plan, 1).lean).toBeCloseTo(0);
  });
  it('rises above the straight line on the way', () => {
    expect(flightAt(plan, 0.5).y).toBeCloseTo((500 + plan.to.y) / 2 - plan.arc);
  });
  it('takes 300 to 560 ms, and Undo 320 to 580', () => {
    expect(planFlight({ ...rest, x: 59, y: 100 }, folder).ms).toBe(300);
    expect(planFlight({ ...rest, y: 3000 }, folder).ms).toBe(560);
    expect(flightBackMs(plan)).toBeGreaterThan(plan.ms);
  });
  it('fades the card out as the paper comes in', () => {
    expect(paperLook(0)).toEqual({ card: { opacity: 1, x: 1, y: 1 }, sheet: { opacity: 0, scale: 1.5 } });
    expect(paperLook(1)).toMatchObject({ card: { opacity: 0 }, sheet: { opacity: 1, scale: 1 } });
  });
  it('gulps once and comes back to rest', () => {
    expect(gulpAt(0)).toEqual({ x: 1, y: 1 });
    expect(gulpAt(FOLDER_FLIGHT.squashAt)).toEqual({ x: 1.07, y: 0.88 });
    expect(gulpAt(1)).toEqual({ x: 1, y: 1 });
  });
});

describe('the dock on the screen', () => {
  const screen = { width: 392, height: 800 };
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `f${i}`);

  it('centres a few folders and starts a long row at its left edge', () => {
    const few = dockPlaces(ids(3), screen, { rolled: 0, inner: false, lift: 0 });
    expect(few[1].x + few[1].w / 2).toBe(8 + (392 - 20) / 2);
    expect(dockRollMost(3, 392, false)).toBe(0);
    const many = dockPlaces(ids(14), screen, { rolled: 0, inner: false, lift: 0 });
    expect(many[0].x).toBe(22);
    // Rolled all the way, the last folder ends as far from the right as the first starts from the left.
    const end = dockPlaces(ids(14), screen, { rolled: dockRollMost(14, 392, false), inner: false, lift: 0 });
    expect(end[13].x + end[13].w).toBeCloseTo(392 - 12 - 14);
  });

  it('scrolls as soon as its folders are wider than the phone, however few they are', () => {
    // An opened folder's own folders stand further apart: six of them pass a phone's edge.
    expect(dockFit(6, 392, false).many).toBe(false);
    expect(dockFit(5, 392, true).many).toBe(false);
    for (const [count, width, inner] of [[6, 392, true], [6, 320, false], [7, 392, false]] as const) {
      expect(dockFit(count, width, inner).many).toBe(true);
      const at = (rolled: number) => dockPlaces(ids(count), { width, height: 800 }, { rolled, inner, lift: 0 });
      expect(at(0)[0].x).toBe(22);
      const last = at(dockRollMost(count, width, inner))[count - 1];
      expect(last.x + last.w).toBeCloseTo(width - 12 - 14);
    }
  });

  it('stands above the bottom edge of the phone', () => {
    const [flat] = dockPlaces(ids(1), screen, { rolled: 0, inner: false, lift: 0 });
    const [raised] = dockPlaces(ids(1), screen, { rolled: 0, inner: false, lift: 24 });
    expect(flat.y - raised.y).toBe(24);
  });
});

describe('which folders the dock holds', () => {
  const folder = (id: string, parent_id: string | null = null) => ({ id, name: id, parent_id }) as DocumentFolder;
  const all = [folder('car'), folder('home'), folder('tax'), folder('kitchen', 'home'), folder('garden', 'home'), folder('oven', 'kitchen')];
  const names = (open: string | null, best: string | null = null) => dockFolders(all, open, best).map((f) => f.id);

  it('holds the top folders at the top, the likely one first', () => {
    expect(names(null)).toEqual(['car', 'home', 'tax']);
    expect(names(null, 'tax')).toEqual(['tax', 'car', 'home']);
  });
  it('holds what is inside an open folder, then its neighbours, then the folder around it', () => {
    expect(names('home')).toEqual(['garden', 'kitchen', 'car', 'tax']);
    expect(names('kitchen')).toEqual(['oven', 'garden', 'home']);
  });
});
