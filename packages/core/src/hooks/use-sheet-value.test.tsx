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
});
