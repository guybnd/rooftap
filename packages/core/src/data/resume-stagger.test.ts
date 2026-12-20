import { describe, expect, it, vi } from 'vitest';
import { createResumeStagger, resumeRank } from './resume-stagger';
import { STORE_MODULES } from '../store-modules';

vi.mock('../report', () => ({ reportError: vi.fn() }));

function fakeTimers() {
  let now = 0;
  const timers: { at: number; cb: () => void }[] = [];
  return {
    set: (cb: () => void, ms: number) => void timers.push({ at: now + ms, cb }),
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers[0];
        if (!t || t.at > end) break;
        timers.shift();
        now = t.at;
        t.cb();
      }
      now = end;
    },
    get now() {
      return now;
    },
  };
}

describe('createResumeStagger', () => {
  it('runs the first after the wait and each next a step later, in order', () => {
    const t = fakeTimers();
    const s = createResumeStagger(t.set, 400, 120);
    const log: [string, number][] = [];
    const a = () => log.push(['a', t.now]);
    const b = () => log.push(['b', t.now]);
    const c = () => log.push(['c', t.now]);
    s.add(a);
    s.add(b);
    s.add(c);
    t.advance(399);
    expect(log).toEqual([]);
    t.advance(1000);
    expect(log).toEqual([
      ['a', 400],
      ['b', 520],
      ['c', 640],
    ]);
  });

  it('does not queue a waiting run twice, and drops a removed one', () => {
    const t = fakeTimers();
    const s = createResumeStagger(t.set, 400, 120);
    let a = 0;
    let b = 0;
    const runA = () => a++;
    const runB = () => b++;
    s.add(runA);
    s.add(runA);
    s.add(runB);
    s.remove(runB);
    t.advance(2000);
    expect([a, b]).toEqual([1, 0]);
  });

  it('starts again with the wait after the queue ran dry', () => {
    const t = fakeTimers();
    const s = createResumeStagger(t.set, 400, 120);
    const at: number[] = [];
    const run = () => at.push(t.now);
    s.add(run);
    t.advance(5000);
    s.add(run);
    t.advance(5000);
    expect(at).toEqual([400, 5400]);
  });

  it('drops the waiting runs on clear', () => {
    const t = fakeTimers();
    const s = createResumeStagger(t.set, 400, 120);
    let ran = 0;
    s.add(() => ran++);
    s.add(() => ran++);
    s.clear();
    t.advance(5000);
    expect(ran).toBe(0);
    expect(s.waiting).toBe(0);
  });

  it('keeps going after a run throws', () => {
    const t = fakeTimers();
    const s = createResumeStagger(t.set, 400, 120);
    let ran = false;
    s.add(() => {
      throw new Error('x');
    });
    s.add(() => (ran = true));
    t.advance(1000);
    expect(ran).toBe(true);
  });
});

describe('rank order', () => {
  it('runs a lower rank first, keeping arrival order within a rank', () => {
    const t = fakeTimers();
    const s = createResumeStagger(t.set, 400, 120);
    const log: string[] = [];
    s.add(() => log.push('rest'), 3);
    s.add(() => log.push('pinned'), 2);
    s.add(() => log.push('home-a'), 1);
    s.add(() => log.push('here'), 0);
    s.add(() => log.push('home-b'), 1);
    t.advance(5000);
    expect(log).toEqual(['here', 'home-a', 'home-b', 'pinned', 'rest']);
  });
});

describe('resumeRank', () => {
  const tableOf = (module: string) => Object.keys(STORE_MODULES).find((t) => STORE_MODULES[t].includes(module as never))!;
  const groceries = tableOf('groceries');
  const recipes = tableOf('recipes');
  const home = new Set([groceries]);

  it('puts the page on screen first, then Home, then the pinned pages, then the rest', () => {
    expect(groceries && recipes).toBeTruthy();
    expect(resumeRank(recipes, { current: 'recipes', pinned: [] }, home)).toBe(0);
    expect(resumeRank(groceries, { current: 'recipes', pinned: [] }, home)).toBe(1);
    expect(resumeRank(recipes, { current: 'costs', pinned: ['home', 'recipes'] }, home)).toBe(2);
    expect(resumeRank(recipes, { current: 'costs', pinned: ['home'] }, home)).toBe(3);
  });

  it("counts Home's tables as the page on screen while Home is open", () => {
    expect(resumeRank(groceries, { current: 'home', pinned: [] }, home)).toBe(0);
    expect(resumeRank(recipes, { current: 'home', pinned: [] }, home)).toBe(3);
  });
});

describe("Home's tables", () => {
  it('are registered by the Home data module', async () => {
    await import('../home/use-home-data');
    const { householdTasks$ } = await import('./stores');
    expect(resumeRank(householdTasks$.collection, { current: null, pinned: [] })).toBe(1);
  });
});

describe('modules with no section of their own', () => {
  it("count as their host section's page (meals in Recipes)", () => {
    const meals = Object.keys(STORE_MODULES).find((t) => STORE_MODULES[t].length === 1 && STORE_MODULES[t][0] === ('meals' as never));
    if (!meals) return;
    expect(resumeRank(meals, { current: 'recipes', pinned: [] }, new Set())).toBe(0);
  });
});
