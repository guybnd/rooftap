// createAssistantApi keeps the last status and settings it read (for a chat
// that opens later), and status({ fresh: true }) never joins a request that
// left before the caller's write.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAssistantApi, forgetAssistantExtras, lastAssistantSettings, lastAssistantStatus, type AssistantCall } from './assistant-api';

afterEach(() => forgetAssistantExtras());

describe('assistant api cache', () => {
  it('remembers the last status and settings it read', async () => {
    const call = vi.fn(async (path: string) =>
      path.endsWith('/status') ? { photos: true, unread: 2 } : { settings: { showCostPerReply: true }, isOwner: true }
    ) as unknown as AssistantCall;
    const api = createAssistantApi(call);
    expect(lastAssistantStatus()).toBeNull();
    await api.status();
    expect(lastAssistantStatus()?.photos).toBe(true);
    await api.settings();
    expect(lastAssistantSettings()?.showCostPerReply).toBe(true);
  });

  it('shares overlapping status reads, but a fresh one asks again', async () => {
    const resolvers: Array<(v: unknown) => void> = [];
    const call = vi.fn(() => new Promise((resolve) => resolvers.push(resolve))) as unknown as AssistantCall;
    const api = createAssistantApi(call);
    const before = api.status();
    const joined = api.status();
    const fresh = api.status({ fresh: true });
    expect(call).toHaveBeenCalledTimes(2);
    resolvers[0]({ unread: 1 });
    resolvers[1]({ unread: 0 });
    expect((await before).unread).toBe(1);
    expect((await joined).unread).toBe(1);
    expect((await fresh).unread).toBe(0);
  });
});
