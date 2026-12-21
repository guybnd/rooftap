// @vitest-environment jsdom
// The household thread's poll (useAssistantThread, HOUSEHOLD_POLL_MS): a poll
// that finds nothing new keeps the same message list, so the thread does not
// redraw; a poll with a new message still shows it.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  lastAssistantSettings,
  lastAssistantStatus,
  rememberAssistantSettings,
  rememberAssistantStatus,
  type AssistantApi,
  type AssistantConversation,
  type AssistantMessage,
  type AssistantStatus,
} from './assistant-api';
import type { AssistantSettings } from './assistant';
import { clearThreadCache, HOUSEHOLD_POLL_MS, useAssistantThread, type ThreadHost } from './assistant-thread';

const conv = (): AssistantConversation =>
  ({ id: 'h1', kind: 'household', title: 'Home', pinned: false, last_active_at: '2026-12-20T09:00:00Z', closes_at: null, pending: 0 }) as AssistantConversation;
const msg = (id: string): AssistantMessage =>
  ({ id, role: 'user', content: id, author: 'Sam', channel: 'app', created_at: '2026-12-20T09:00:00Z', proposal: null, cost_micros: null }) as AssistantMessage;

function host(messages: () => AssistantMessage[]): ThreadHost {
  const api = {
    messages: vi.fn(async () => ({ conversation: conv(), messages: messages() })),
    settings: vi.fn(async () => ({ settings: { showCostPerReply: false } })),
    status: vi.fn(async () => ({ photos: false })),
    conversations: vi.fn(async () => [conv()]),
  } as unknown as AssistantApi;
  return { api, presence: () => 'here', toast: { error: vi.fn(), message: vi.fn() } };
}

describe('household poll', () => {
  it('keeps the same messages array when nothing changed, and takes a new one when something did', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let server = [msg('m1'), msg('m2')];
      const h = host(() => server.map((m) => ({ ...m })));
      const { result } = renderHook(() => useAssistantThread({ id: 'h1' }, h));
      await waitFor(() => expect(result.current.messages.length).toBe(2));
      const first = result.current.messages;
      const firstConversation = result.current.conversation;
      const calls = (h.api.messages as ReturnType<typeof vi.fn>).mock.calls.length;

      await act(async () => {
        await vi.advanceTimersByTimeAsync(HOUSEHOLD_POLL_MS);
      });
      expect((h.api.messages as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls + 1);
      expect(result.current.messages).toBe(first);
      expect(result.current.conversation).toBe(firstConversation);

      server = [...server, msg('m3')];
      await act(async () => {
        await vi.advanceTimersByTimeAsync(HOUSEHOLD_POLL_MS);
      });
      expect(result.current.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a thread mounted hidden', () => {
  it('reads the household settings and status only when it first shows, and once', async () => {
    const h = host(() => []);
    const { rerender } = renderHook(({ active }) => useAssistantThread({ id: 'new' }, h, { active }), {
      initialProps: { active: false },
    });
    await act(async () => {});
    expect(h.api.settings).not.toHaveBeenCalled();
    expect(h.api.status).not.toHaveBeenCalled();

    rerender({ active: true });
    await waitFor(() => expect(h.api.status).toHaveBeenCalledTimes(1));
    expect(h.api.settings).toHaveBeenCalledTimes(1);

    // Closing and opening again does not ask again.
    rerender({ active: false });
    rerender({ active: true });
    await act(async () => {});
    expect(h.api.status).toHaveBeenCalledTimes(1);
    expect(h.api.settings).toHaveBeenCalledTimes(1);
  });
});

describe('a chat opened after the launch status', () => {
  it('shows the photo button and per-reply cost from the last read at once, with no request while closed', async () => {
    rememberAssistantStatus({ photos: true } as AssistantStatus);
    rememberAssistantSettings({ showCostPerReply: true } as AssistantSettings);
    try {
      const h = host(() => []);
      const { result } = renderHook(() => useAssistantThread({ id: 'new' }, h, { active: false }));
      expect(result.current.photos).toBe(true);
      expect(result.current.showCost).toBe(true);
      await act(async () => {});
      expect(h.api.status).not.toHaveBeenCalled();
      expect(h.api.settings).not.toHaveBeenCalled();
    } finally {
      clearThreadCache();
    }
    expect(lastAssistantStatus()).toBeNull();
    expect(lastAssistantSettings()).toBeNull();
  });

  it('remembers what an open chat read, for the next chat', async () => {
    const h = host(() => []);
    (h.api.status as ReturnType<typeof vi.fn>).mockResolvedValue({ photos: true });
    (h.api.settings as ReturnType<typeof vi.fn>).mockResolvedValue({ settings: { showCostPerReply: true } });
    try {
      renderHook(() => useAssistantThread({ id: 'new' }, h, { active: true }));
      await waitFor(() => expect(lastAssistantStatus()?.photos).toBe(true));
      await waitFor(() => expect(lastAssistantSettings()?.showCostPerReply).toBe(true));
      const next = renderHook(() => useAssistantThread({ id: 'new' }, host(() => []), { active: false }));
      expect(next.result.current.photos).toBe(true);
      expect(next.result.current.showCost).toBe(true);
    } finally {
      clearThreadCache();
    }
  });
});

describe('the unread count after a write', () => {
  it('asks a fresh status after opening a thread (which marks it read) and after a decision', async () => {
    const h = host(() => [msg('m1')]);
    (h.api as unknown as { decide: unknown }).decide = vi.fn(async () => ({ message: msg('m1'), outcome: null }));
    const { result } = renderHook(() => useAssistantThread({ id: 'c1' }, h, { active: false }));
    await waitFor(() => expect(h.api.status).toHaveBeenCalledTimes(1));
    expect(h.api.status).toHaveBeenLastCalledWith({ fresh: true });
    await act(async () => {
      await result.current.decide('m1', 'confirm');
    });
    expect(h.api.status).toHaveBeenCalledTimes(2);
    expect(h.api.status).toHaveBeenLastCalledWith({ fresh: true });
  });
});
