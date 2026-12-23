// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistantConversation } from './assistant-api';
import type { ThreadHost } from './assistant-thread';
import { onAssistantPopup } from '../../assistant-door';
import { chatChipLabel, usePopupThread, type PopupThreadHost, type PopupThreadProps } from './use-popup-thread';

const state = vi.hoisted(() => ({
  host: null as unknown,
  conversation: null as unknown,
  announce: vi.fn(),
  undoDelete: vi.fn(async () => true),
  archive: true,
}));
vi.mock('./assistant-thread', async (original) => ({
  ...(await original<object>()),
  useAssistantThread: (_: unknown, host: unknown) => {
    state.host = host;
    return { conversation: state.conversation, loadError: null, thinking: false, send: vi.fn(), reload: vi.fn(), remove: vi.fn(async () => false) };
  },
}));
vi.mock('./assistant-answers', async (original) => ({ ...(await original<object>()), announceAnswer: state.announce }));
vi.mock('../../archive-undo', async (original) => ({ ...(await original<object>()), deleteConversation: state.undoDelete }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ server: (id: string) => id !== 'assistant.archive' || state.archive, isEnabled: () => true }) }));

const chat = { id: 'c1', kind: 'chat', title: 'Bins', pinned: false, pending: 0, last_active_at: '', closes_at: null } as unknown as AssistantConversation;
const threadHost = () => state.host as ThreadHost;

function render(over: Partial<PopupThreadProps> = {}) {
  const props: PopupThreadProps = {
    open: true,
    target: { id: 'new', kind: 'quick' },
    back: null,
    onMinimize: vi.fn(),
    onNavigateAway: vi.fn(),
    onDismissBack: vi.fn(),
    onFresh: vi.fn(),
    onConversation: vi.fn(),
    ...over,
  };
  const markRead = vi.fn(async () => {});
  const host = { api: { markRead }, inFront: () => true, go: vi.fn(), toast: { error: vi.fn(), message: vi.fn() } } as unknown as PopupThreadHost;
  return { props, host, markRead, ...renderHook((p: PopupThreadProps) => usePopupThread(p, host), { initialProps: props }) };
}

describe('usePopupThread', () => {
  beforeEach(() => {
    state.conversation = null;
    state.archive = true;
    vi.clearAllMocks();
  });

  it('lights a dot for a reply while it waits as a pill, and a banner otherwise', () => {
    const answer = { conversation: chat, reply: {} } as never;
    const { result, props, markRead, rerender } = render({ open: false, back: 'pill' });
    expect(threadHost().presence()).toBe('away');
    act(() => threadHost().onAway?.(answer));
    expect(result.current.backProps?.waiting).toBe(true);
    expect(markRead).toHaveBeenCalledWith('c1', { seen: true });
    expect(state.announce).not.toHaveBeenCalled();
    rerender({ ...props, open: true, back: null });
    expect(result.current.backProps).toBeNull();
    expect(threadHost().presence()).toBe('here');
    rerender({ ...props, open: false, back: 'pill' });
    expect(result.current.backProps?.waiting).toBe(false);
    rerender({ ...props, open: false, back: null });
    act(() => threadHost().onAway?.(answer));
    expect(state.announce).toHaveBeenCalledOnce();
  });

  it('opens its page and the list of chats after it puts the card away', () => {
    state.conversation = chat;
    const { result, props, host } = render();
    act(() => result.current.expand?.());
    act(() => result.current.chats.all());
    expect(host.go).toHaveBeenNthCalledWith(1, '/assistant/c1');
    expect(host.go).toHaveBeenNthCalledWith(2, '/assistant');
    expect(props.onMinimize).toHaveBeenCalledTimes(2);
  });

  it('picks another chat, and only closes the list for the one on show', () => {
    state.conversation = chat;
    const asked = vi.fn();
    const off = onAssistantPopup(asked);
    const { result } = render();
    act(() => result.current.chats.toggle());
    expect(result.current).toMatchObject({ title: 'Chats', status: null, canHop: false, remove: null, expand: null });
    act(() => result.current.chats.pick('c1'));
    expect(asked).not.toHaveBeenCalled();
    expect(result.current.chats.shown).toBe(false);
    act(() => result.current.chats.pick('c2'));
    expect(asked).toHaveBeenCalledWith({ conversationId: 'c2' });
    off();
  });

  it('starts fresh only once a chat is gone, and never offers to delete the household one', async () => {
    state.conversation = chat;
    const { result, props, rerender } = render();
    await act(async () => result.current.remove?.());
    expect(state.undoDelete).toHaveBeenCalledOnce();
    expect(props.onFresh).toHaveBeenCalledOnce();
    // An older server asks first; the person said no.
    state.archive = false;
    rerender({ ...props });
    await act(async () => result.current.remove?.());
    expect(props.onFresh).toHaveBeenCalledOnce();
    state.conversation = { ...chat, kind: 'household' };
    rerender({ ...props });
    expect(result.current.remove).toBeNull();
  });

  it('drops "helper" from a chip', () => {
    expect(chatChipLabel({ helper: null, label: 'Rooftap' })).toBe('Rooftap');
    expect(chatChipLabel({ helper: 'groceries', label: 'Groceries helper' })).not.toMatch(/helper/);
  });
});
