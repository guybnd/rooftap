// @vitest-environment jsdom
// A message sent again after an error is the same message (ASSIST-4), and a
// very long chat opens on its newest messages with older ones a page away (ASSIST-8).
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssistantApi, AssistantConversation, AssistantMessage } from './assistant-api';
import { clearThreadCache, HOUSEHOLD_POLL_MS, useAssistantThread, type ThreadHost } from './assistant-thread';
import { useThreadWindow } from './use-thread-window';

const conv = (kind = 'quick'): AssistantConversation =>
  ({ id: 'c1', kind, title: 'Chat', pinned: false, last_active_at: '2026-12-20T09:00:00Z', closes_at: null, pending: 0 }) as AssistantConversation;
const msg = (id: string, role = 'user', minute = 0): AssistantMessage =>
  ({
    id,
    role,
    content: id,
    author: 'Sam',
    channel: 'app',
    created_at: new Date(Date.UTC(2026, 11, 20, 9, minute)).toISOString(),
    proposal: null,
    cost_micros: null,
  }) as AssistantMessage;

function host(over: Record<string, unknown>): ThreadHost {
  const api = {
    messages: vi.fn(async () => ({ conversation: conv(), messages: [] })),
    settings: vi.fn(async () => ({ settings: { showCostPerReply: false } })),
    status: vi.fn(async () => ({ photos: false })),
    conversations: vi.fn(async () => []),
    ...over,
  } as unknown as AssistantApi;
  return { api, presence: () => 'here', toast: { error: vi.fn(), message: vi.fn() } };
}

afterEach(() => clearThreadCache());

describe('sending again after an error', () => {
  it('sends the same message id until it gets through, then a new one', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network request failed'))
      .mockImplementation(async (input: { messageId: string }) => ({
        conversation: conv(),
        messages: [msg(input.messageId), msg(`reply-${input.messageId}`, 'assistant')],
      }));
    const h = host({ send });
    const { result } = renderHook(() => useAssistantThread({ id: 'new' }, h));
    const ids = () => send.mock.calls.map(([input]) => input.messageId);

    await act(async () => void (await result.current.send('Add milk')));
    await act(async () => void (await result.current.send('Add milk')));
    expect(ids()[0]).toEqual(expect.any(String));
    expect(ids()[1]).toBe(ids()[0]);
    expect(result.current.messages.map((m) => m.id)).toEqual([ids()[0], `reply-${ids()[0]}`]);

    // Got through: the same words again are a new ask. So are other words after an error.
    await act(async () => void (await result.current.send('Add milk')));
    expect(ids()[2]).not.toBe(ids()[0]);
    send.mockRejectedValueOnce(new Error('Network request failed'));
    await act(async () => void (await result.current.send('Add eggs')));
    await act(async () => void (await result.current.send('Add bread')));
    expect(ids()[4]).not.toBe(ids()[3]);
  });
});

describe('a chat longer than one page', () => {
  it('loads the page before the oldest message, and a refresh keeps it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let newest = [msg('m3', 'user', 3), msg('m4', 'user', 4)];
      const messages = vi.fn(async (_id: string, opts: { before?: string } = {}) =>
        opts.before
          ? { conversation: conv('household'), messages: [msg('m1', 'user', 1), msg('m2', 'user', 2), msg('m3', 'user', 3)], more: false }
          : { conversation: conv('household'), messages: newest, more: true }
      );
      const h = host({ messages });
      const { result } = renderHook(() => useAssistantThread({ id: 'c1' }, h));
      await waitFor(() => expect(result.current.messages).toHaveLength(2));
      expect(result.current.more).toBe(true);

      await act(async () => void (await result.current.loadEarlier()));
      expect(messages).toHaveBeenLastCalledWith('c1', { before: msg('m3', 'user', 3).created_at });
      expect(result.current.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
      expect(result.current.more).toBe(false);

      newest = [msg('m4', 'user', 4), msg('m5', 'user', 5)];
      await act(async () => {
        await vi.advanceTimersByTimeAsync(HOUSEHOLD_POLL_MS);
      });
      expect(result.current.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
      expect(result.current.more).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers Show earlier while the server has older messages, and asks for them at the top', () => {
    const load = vi.fn();
    const { result, rerender } = renderHook(({ length, more }) => useThreadWindow(length, null, { more, load }), {
      initialProps: { length: 100, more: true },
    });
    act(() => result.current.showEarlier());
    expect(load).not.toHaveBeenCalled();
    expect(result.current.start).toBe(52);
    act(() => result.current.showEarlier());
    expect(load).not.toHaveBeenCalled();
    act(() => result.current.showEarlier());
    expect(load).toHaveBeenCalledTimes(1);
    expect(result.current.start).toBe(0);
    expect(result.current.hasEarlier).toBe(true);
    rerender({ length: 120, more: false });
    expect(result.current.start).toBe(8);
    act(() => result.current.showEarlier());
    expect(load).toHaveBeenCalledTimes(1);
    expect(result.current.hasEarlier).toBe(false);
  });
});
