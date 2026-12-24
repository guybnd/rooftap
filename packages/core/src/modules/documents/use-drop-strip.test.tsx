// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast } from '../../app-toast';
import type { UnifiedDocument } from './documents';

const saveDocumentReminder = vi.hoisted(() => vi.fn(async (): Promise<string | null> => 'todo'));
vi.mock('./use-document-actions', async (real) => ({ ...(await real<object>()), saveDocumentReminder }));
const { useDropStrip } = await import('./use-drop-strip');

const doc = (id: string, over: Partial<UnifiedDocument> = {}) => ({ key: id, storeId: id, private: false, expiryDate: null, ...over }) as UnifiedDocument;
const said: string[] = [];
const switches = vi.fn(async () => true);
const bin = vi.fn();
const share = vi.fn();
const load = vi.fn(async () => {});

function open(docs: UnifiedDocument[], over: { remind?: boolean; reminderByDoc?: Record<string, string>; mine?: string[] } = {}) {
  const filing = {
    adopt: async (d: UnifiedDocument) => ({ id: `row-of-${d.key}` }),
    justMeSwitch: (d: UnifiedDocument) => ((over.mine ?? []).includes(d.key) ? { checked: d.private, onChange: switches } : null),
    binWithUndo: bin,
    select: { on: false, exit: () => {} },
  };
  return renderHook(() => useDropStrip({ page: { docs, reminderByDoc: over.reminderByDoc ?? {}, load }, filing: filing as never, getClient: () => ({}) as never, remind: over.remind ?? true, share })).result;
}
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T10:00:00') });
  vi.clearAllMocks();
  said.length = 0;
  const say = (text: string) => said.push(text);
  setAppToast({ message: say, success: say, error: say });
});
afterEach(() => {
  setAppToast(null);
  vi.useRealTimers();
});

describe('which tiles show (HOUP-1136)', () => {
  it('all four for a file of yours', () => expect(open([doc('a')], { mine: ['a'] }).current.offer(['a'])).toEqual(['share', 'remind', 'justMe', 'bin']));
  it('leaves out what would do nothing', () => {
    expect(open([doc('a')], { reminderByDoc: { a: 't' } }).current.offer(['a'])).toEqual(['share', 'bin']);
    expect(open([doc('a', { private: true })], { mine: ['a'], remind: false }).current.offer(['a'])).toEqual(['share', 'bin']);
  });
  it('several files share no sheet, and a folder has no tiles', () => {
    const { current } = open([doc('a'), doc('b')]);
    expect(current.offer(['a', 'b'])).toEqual(['remind', 'bin']);
    expect(current.offer(['folder:tax'])).toEqual([]);
  });
});

describe('what a drop does', () => {
  it('a reminder says its day once the card is home, and the tile jumps', async () => {
    const strip = open([doc('a', { expiryDate: '2027-02-06' })]);
    let home = () => {};
    act(() => strip.current.run(['a'], 'remind', new Promise((r) => (home = r))));
    await flush();
    expect(saveDocumentReminder).toHaveBeenCalledTimes(1);
    expect(said).toEqual([]);
    home();
    await flush();
    expect(said[0]).toMatch(/^Reminder set for .*Jan/);
    expect([...strip.current.jumping]).toEqual(['a']);
    expect(load).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1000));
    expect(strip.current.jumping.size).toBe(0);
  });

  it('a reminder the server refused says so, and nothing jumps', async () => {
    saveDocumentReminder.mockResolvedValueOnce(null);
    const strip = open([doc('a')]);
    act(() => strip.current.run(['a'], 'remind', Promise.resolve()));
    await flush();
    expect(said).toEqual(["Couldn't set that reminder"]);
    expect(strip.current.jumping.size).toBe(0);
  });

  it('one of two refused: it says so, and shows the one that was saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    saveDocumentReminder.mockRejectedValueOnce(new Error('no'));
    const strip = open([doc('a'), doc('b')]);
    act(() => strip.current.run(['a', 'b'], 'remind', Promise.resolve()));
    await flush();
    expect(saveDocumentReminder).toHaveBeenCalledTimes(2);
    expect(said).toEqual(["Couldn't set every reminder"]);
    expect(load).toHaveBeenCalled();
  });

  it('Just me takes only the files that are yours; a refusal has its own words', async () => {
    const strip = open([doc('a'), doc('b')], { mine: ['a'] });
    act(() => strip.current.run(['a', 'b'], 'justMe', Promise.resolve()));
    await flush();
    expect(switches).toHaveBeenCalledTimes(1);
    expect(said).toEqual(['Only you can see it']);
    switches.mockResolvedValueOnce(false);
    act(() => strip.current.run(['a'], 'justMe', Promise.resolve()));
    await flush();
    expect(said).toHaveLength(1);
  });

  it('Share opens once the card is home, and Bin starts at once', async () => {
    const strip = open([doc('a')]);
    let home = () => {};
    const back = new Promise<void>((r) => (home = r));
    act(() => strip.current.run(['a'], 'share', back));
    act(() => strip.current.run(['a'], 'bin', back));
    await flush();
    expect(bin).toHaveBeenCalledTimes(1);
    expect(share).not.toHaveBeenCalled();
    home();
    await flush();
    expect(share).toHaveBeenCalledTimes(1);
  });
});
