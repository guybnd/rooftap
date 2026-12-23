// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOTION_DURATIONS_MS } from '../tokens';
import { useSheetValue } from './use-sheet-value';

describe('useSheetValue', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('keeps its value while the sheet leaves, then runs what comes after', () => {
    const { result } = renderHook(() => useSheetValue<string>());
    act(() => result.current.show('a'));
    const then = vi.fn();
    act(() => result.current.hide(then));
    expect(result.current).toMatchObject({ value: 'a', open: false });
    expect(then).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(MOTION_DURATIONS_MS.exit));
    expect(result.current.value).toBeNull();
    expect(then).toHaveBeenCalledOnce();
  });

  it('a second close while it leaves still runs what comes after, once', () => {
    const { result } = renderHook(() => useSheetValue<string>());
    act(() => result.current.show('a'));
    const then = vi.fn();
    act(() => result.current.hide(then));
    act(() => result.current.hide());
    act(() => void vi.advanceTimersByTime(MOTION_DURATIONS_MS.exit * 2));
    expect(then).toHaveBeenCalledOnce();
  });

  it('does not go blank when it reopens before it has left', () => {
    const { result } = renderHook(() => useSheetValue<string>());
    act(() => result.current.show('a'));
    act(() => result.current.hide());
    act(() => result.current.show('b'));
    act(() => void vi.advanceTimersByTime(MOTION_DURATIONS_MS.exit * 2));
    expect(result.current).toMatchObject({ value: 'b', open: true });
  });

  it('saves once the sheet has left, and closes with it', () => {
    const { result } = renderHook(() => useSheetValue<string>());
    act(() => result.current.show('a'));
    const write = vi.fn();
    act(() => result.current.save(write));
    expect(result.current).toMatchObject({ value: 'a', open: false });
    expect(write).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(MOTION_DURATIONS_MS.exit));
    expect(write).toHaveBeenCalledOnce();
    expect(result.current.value).toBeNull();
  });

  it('never loses a save: a quick reopen or a closed screen runs it at once', () => {
    const { result, unmount } = renderHook(() => useSheetValue<string>());
    const first = vi.fn();
    const second = vi.fn();
    act(() => result.current.show('a'));
    act(() => result.current.save(first));
    act(() => result.current.show('b'));
    expect(first).toHaveBeenCalledOnce();
    act(() => result.current.save(second));
    unmount();
    expect(second).toHaveBeenCalledOnce();
    act(() => void vi.advanceTimersByTime(MOTION_DURATIONS_MS.exit * 2));
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });

  it('gives each opening its own key, which stays while the sheet leaves', () => {
    const { result } = renderHook(() => useSheetValue<string>());
    act(() => result.current.show('a'));
    const { key } = result.current;
    act(() => result.current.hide());
    act(() => void vi.advanceTimersByTime(MOTION_DURATIONS_MS.exit));
    expect(result.current.key).toBe(key);
    act(() => result.current.show('a'));
    expect(result.current.key).not.toBe(key);
  });

  it('closes at once where sheets have no exit', () => {
    const { result } = renderHook(() => useSheetValue<string>({ exitMs: 0 }));
    const write = vi.fn();
    act(() => result.current.show('a'));
    act(() => result.current.save(write));
    expect(write).toHaveBeenCalledOnce();
    expect(result.current).toMatchObject({ value: null, open: false });
  });
});
