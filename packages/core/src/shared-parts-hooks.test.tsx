// @vitest-environment jsdom
// The small parts whose logic the web and the phone share: the timer chip, the
// server update panel, the crash screen and Shopper's price drawings.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast } from './app-toast';
import { createServerUpdateApi, resetServerUpdate, useServerUpdatePanel } from './server-update-store';
import { priceChartDrawing, sparklineDrawing, wantFragment } from './modules/shopper/shopper-parts';
import type { ShopperRowSummary } from './modules/shopper/shopper';
import { stepTimerChip } from './modules/recipes/use-step-timer-chip';
import { useCrashReport } from './use-crash-report';

const enabled = vi.hoisted(() => ({ outcome: 'off' as unknown, calls: [] as unknown[] }));
vi.mock('./crash-report-device', () => ({
  reportCrash: vi.fn(async (_r: unknown, _s: unknown, opts: { byHand?: boolean }) => {
    enabled.calls.push(opts);
    return opts.byHand ? { result: 'new', to: 'team' } : enabled.outcome;
  }),
}));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const UPDATE = { current: '1.4.0', latest: '1.5.0', url: 'https://github.com/guybnd/rooftap/releases/tag/v1.5.0' };

describe('stepTimerChip', () => {
  it('does the one thing its state allows', () => {
    const calls = { onStart: vi.fn(), onPause: vi.fn(), onResume: vi.fn(), onDismiss: vi.fn() };
    const chip = (state: 'running' | 'paused' | 'done' | null) =>
      stepTimerChip({ label: 'Pasta', seconds: 600, running: state && ({ state } as never), ...calls });
    chip(null).action();
    chip('running').action();
    chip('paused').action();
    chip('done').action();
    for (const fn of Object.values(calls)) expect(fn).toHaveBeenCalledTimes(1);
    expect(chip('done').aria).toBe('Pasta is done, dismiss');
  });
});

describe('Shopper price drawings', () => {
  const series = [
    { day: '2026-12-01', cents: 1000 },
    { day: '2026-12-02', cents: 2000 },
  ];
  it('draws nothing for one day', () => {
    expect(sparklineDrawing(series.slice(0, 1))).toBeNull();
    expect(priceChartDrawing(series.slice(0, 1), null, 'AUD', { width: 320, height: 120, pad: 8 })).toBeNull();
  });
  it('keeps the usual band inside the axis', () => {
    const chart = priceChartDrawing(series, { from: 500, to: 2500 }, 'AUD', { width: 320, height: 120, pad: 8 })!;
    expect(chart.band).toEqual({ x: 0, y: 8, width: 320, height: 104 });
    expect(chart.points).toBe('8.0,86.0 312.0,34.0');
    expect(chart.today).toEqual({ cx: 312, cy: 34 });
  });
  it('says the most useful thing about a row', () => {
    const row = (want: object, verdict: object = {}) => wantFragment({ want: { status: 'watching', ...want }, verdict } as unknown as ShopperRowSummary, 'AUD');
    expect(row({ status: 'bought' })).toBe('bought');
    expect(row({ target_cents: 5000, best_cents: 9000 })).toMatch(/^target .*50/);
    expect(row({ best_store: 'Kmart' })).toBe('Kmart');
    expect(row({})).toBeNull();
  });
});

describe('useServerUpdatePanel', () => {
  beforeEach(() => resetServerUpdate());
  const setup = (updater: unknown, install: Response) => {
    const request = vi.fn(async (path: string, _init?: RequestInit) => (path.endsWith('/install') ? install : json({ update: UPDATE, updater })));
    const api = createServerUpdateApi(request);
    return { request, ...renderHook(() => useServerUpdatePanel(api, 'me')) };
  };

  it('asks first, then starts the update', async () => {
    const { result, request } = setup({ installed: true, pending: false, status: null }, json({}));
    await waitFor(() => expect(result.current?.kind).toBe('ready'));
    expect(result.current!.startLabel).toBe('Update to 1.5.0');
    act(() => result.current!.askToStart());
    expect(result.current!.confirming).toBe(true);
    await act(() => result.current!.start());
    expect(request).toHaveBeenCalledWith('/api/server-update/install', { method: 'POST', body: '{"version":"1.5.0"}' });
    expect(result.current!.confirming).toBe(false);
  });

  it('stays on the confirm step and says why when the server refuses', async () => {
    const error = vi.fn();
    setAppToast({ error, success: vi.fn(), message: vi.fn() } as never);
    const { result } = setup({ installed: true, pending: false, status: null }, json({ error: 'Disk is full.' }, 500));
    await waitFor(() => expect(result.current?.kind).toBe('ready'));
    act(() => result.current!.askToStart());
    await act(() => result.current!.start());
    expect(error.mock.calls[0]?.[0]).toBe('Disk is full.');
    expect(result.current!.confirming).toBe(true);
    expect(result.current!.starting).toBe(false);
  });

  it('has no button without the one-click updater', async () => {
    const { result } = setup(null, json({}));
    await waitFor(() => expect(result.current?.kind).toBe('manual'));
    expect(result.current!.startLabel).toBeNull();
  });
});

describe('useCrashReport', () => {
  const reporter = { context: () => ({ platform: 'web' as const, path: '/home', os: null }), send: vi.fn(), keepOffline: true, where: 'on this phone' };
  it('sends once, and by hand only when reports are off', async () => {
    const error = new Error('boom');
    const { result, rerender } = renderHook(() => useCrashReport(error, reporter));
    expect(result.current.status).toBe('Sending a report');
    await waitFor(() => expect(result.current.status).toBe('Reports are off on this phone'));
    rerender();
    expect(enabled.calls).toEqual([{ keepOffline: true }]);
    await act(async () => result.current.sendByHand!());
    expect(enabled.calls).toHaveLength(2);
    expect(result.current.sendByHand).toBeNull();
    expect(result.current.detailsNote).toMatch(/^This is everything/);
  });
});
