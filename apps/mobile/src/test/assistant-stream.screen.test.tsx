// A streamed reply re-renders the thread on every chunk. The bubbles above it
// are memoised (MessageBubble), so a chunk parses only the draft, not every
// message again; and the replies with changed rows read their stores once for
// the thread (LiveStoresProvider), so two replies that changed setup items
// fetch the setup stores once, not once each.
import * as React from 'react';
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AssistantMessage } from '@homeup/core';
import { renderScreen } from './render-screen';

const calls = vi.hoisted(() => ({ parsed: [] as string[], setupStores: 0 }));

vi.mock('@homeup/core', async (original) => {
  const m = (await original()) as typeof import('@homeup/core');
  return {
    ...m,
    parseReply: (text: string) => {
      calls.parsed.push(text);
      return m.parseReply(text);
    },
  };
});
// The thread's stores are core's own (use-live-changes.ts), so the count sits on core's file.
vi.mock('../../../../packages/core/src/data/setup-stores', async (original) => {
  const m = (await original()) as typeof import('@homeup/core');
  return {
    ...m,
    listSetupStores: (...args: Parameters<typeof m.listSetupStores>) => {
      calls.setupStores++;
      return m.listSetupStores(...args);
    },
  };
});

function message(id: string, role: 'user' | 'assistant', content: string, extra: Partial<AssistantMessage> = {}): AssistantMessage {
  return { id, role, content, author: null, channel: 'app', created_at: '2026-11-01T00:00:00Z', proposal: null, cost_micros: null, ...extra } as AssistantMessage;
}

const MESSAGES: AssistantMessage[] = [
  message('m1', 'user', 'Add a smoke alarm check'),
  message('m2', 'assistant', 'Added the smoke alarm.', {
    changes: [{ tool: 'create_setup_item', module: 'setup', verb: 'added', id: 'setup-1', summary: 'Add "Smoke alarm" to Setup' }],
  }),
  message('m3', 'user', 'And the fire blanket'),
  message('m4', 'assistant', 'Added the fire blanket.', {
    changes: [{ tool: 'create_setup_item', module: 'setup', verb: 'added', id: 'setup-2', summary: 'Add "Fire blanket" to Setup' }],
  }),
  message('m5', 'user', 'What else?'),
];

const harness = vi.hoisted(() => ({ setDraft: null as null | ((text: string) => void) }));

function thread(draft: string) {
  return {
    loading: false,
    loadError: null,
    reload: async () => {},
    messages: MESSAGES,
    sending: true,
    thinking: true,
    draft: { text: draft, status: null },
    kind: 'private',
    showCost: false,
    deciding: null,
    decide: async () => {},
    send: async () => true,
    blocked: null,
    helper: null,
    conversation: null,
  };
}

describe('Assistant thread while a reply streams', () => {
  it('parses only the draft per chunk and fetches setup stores once for the thread', async () => {
    const { ThreadMessages } = await import('@/features/assistant/thread-body');
    function Harness() {
      const [draft, setDraft] = React.useState('Checking');
      harness.setDraft = setDraft;
      return <ThreadMessages thread={thread(draft) as never} />;
    }
    const r = await renderScreen(Harness, { modules: ['setup', 'assistant'] });
    expect(r.text()).toContain('Added the fire blanket.');
    expect(calls.setupStores).toBe(1);

    calls.parsed = [];
    for (const text of ['Checking the', 'Checking the house', 'Checking the house for']) {
      await act(async () => harness.setDraft!(text));
    }
    expect(r.text()).toContain('Checking the house for');
    // One parse per chunk, the draft's: the five bubbles above it draw nothing again.
    expect(calls.parsed).toEqual(['Checking the', 'Checking the house', 'Checking the house for']);
    expect(calls.setupStores).toBe(1);
    r.unmount();
  });
});

describe('a chat longer than one page of messages', () => {
  it('offers Show earlier while the server has older messages, and asks for them', async () => {
    const { ThreadMessages } = await import('@/features/assistant/thread-body');
    const loadEarlier = vi.fn();
    const long = { ...thread(''), sending: false, thinking: false, draft: null, more: true, loadEarlier };
    const r = await renderScreen(() => <ThreadMessages thread={long as never} />, { modules: ['setup', 'assistant'] });
    await act(async () => void fireEvent.click(screen.getByText('Show earlier')));
    expect(loadEarlier).toHaveBeenCalledTimes(1);
    r.unmount();
  });
});
