// @vitest-environment jsdom
// The hooks both apps' settings panels are drawn from.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast } from './app-toast';
import type { AiProvidersStatus } from './ai-providers';
import { useMoneyField, useNumberField } from './hooks/use-typed-field';
import type { AssistantApi } from './modules/assistant/assistant-api';
import { DEFAULT_ASSISTANT_SETTINGS } from './modules/assistant/assistant';
import { useAssistantSettings } from './modules/assistant/use-assistant-settings';
import { withMemberLimit } from './modules/assistant/use-assistant-spending';
import type { HomeAssistantStatus } from './modules/assistant/home-assistant';
import { useHomeAssistant, withHomeAssistantTool } from './modules/assistant/use-home-assistant';
import { mergedAisleOrder } from './modules/groceries/use-groceries-settings';
import type { ApiClient } from './api-client';
import { siteName } from './site-name';
import { useAiProviders } from './use-ai-providers';

vi.mock('./modules-store', async (real) => ({ ...(await real<object>()), useModules: () => ({ server: () => true, isEnabled: () => true }) }));

const said = { message: vi.fn(), success: vi.fn(), error: vi.fn() };
beforeEach(() => setAppToast(said));
afterEach(() => {
  setAppToast(null);
  vi.useRealTimers();
  vi.clearAllMocks();
});
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('typed fields', () => {
  it('keeps a number in range and saves only a new one', () => {
    const onSave = vi.fn();
    const { result } = renderHook(() => useNumberField(80, { min: 1, max: 100, onSave }));
    act(() => result.current.type('9x99'));
    expect(result.current.text).toBe('999');
    act(() => result.current.leave());
    expect(result.current.text).toBe('100');
    expect(onSave).toHaveBeenCalledWith(100);
    act(() => result.current.type('80'));
    act(() => result.current.leave());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('reads an amount in cents, and an empty field as none', () => {
    const onSave = vi.fn();
    const { result } = renderHook(() => useMoneyField(1000, onSave));
    expect(result.current.text).toBe('10.00');
    act(() => result.current.type('12.5'));
    act(() => result.current.leave());
    expect(onSave).toHaveBeenLastCalledWith(1250);
    act(() => result.current.type(' '));
    act(() => result.current.leave());
    expect(onSave).toHaveBeenLastCalledWith(null);
  });
});

describe('assistant settings', () => {
  it('two modules changed in a row both stay', async () => {
    let server = { ...DEFAULT_ASSISTANT_SETTINGS };
    const saveSettings = vi.fn(async (patch: Partial<typeof server>) => {
      server = { ...server, ...patch, trust: { ...server.trust, ...patch.trust } };
      return { settings: server };
    });
    const api = { settings: async () => ({ settings: server, isOwner: true }), saveSettings } as unknown as AssistantApi;
    const { result } = renderHook(() => useAssistantSettings(api));
    await flush();
    act(() => {
      void result.current.save({ trust: { calendar: 'act' } });
      void result.current.save({ trust: { groceries: 'read' } });
    });
    expect(result.current.settings?.trust).toMatchObject({ calendar: 'act', groceries: 'read' });
    await flush();
    expect(result.current.settings?.trust).toMatchObject({ calendar: 'act', groceries: 'read' });
    expect(saveSettings).toHaveBeenNthCalledWith(1, { trust: { calendar: 'act' } });
  });
});

describe('Home Assistant', () => {
  it('asks for the tools again when a save went through after the list had failed', async () => {
    const status = { canStore: true, isOwner: true, connection: { url: 'http://ha:8123', trust: 'ask', allowedTools: null } } as unknown as HomeAssistantStatus;
    const tools = [{ name: 'on', description: '', kind: 'write' }];
    const homeAssistantTools = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ tools });
    const api = { homeAssistant: async () => status, homeAssistantTools, saveHomeAssistant: async () => ({ status, tools: null }) } as unknown as AssistantApi;
    const { result } = renderHook(() => useHomeAssistant(api));
    await flush();
    expect(result.current).toMatchObject({ tools: null, error: 'down' });
    act(() => result.current.edit());
    await act(async () => void (await result.current.connect()));
    await flush();
    expect(result.current).toMatchObject({ tools, error: null });
  });
});

describe('AI providers', () => {
  const status = {
    providers: [{ id: 'openai', label: 'OpenAI', builtIn: true, isSet: true }],
    models: [{ ref: 'openai/x', provider: 'openai' }, { ref: 'gemini/y', provider: 'gemini' }],
    settings: { defaults: {}, custom: [], extraModels: [], offered: null },
  } as unknown as AiProvidersStatus;

  it('offers only models with a key, and stays hidden for anyone but an operator', async () => {
    const { result } = renderHook(() => useAiProviders({ json: async () => status } as unknown as ApiClient));
    await flush();
    expect(result.current.ready.map((m) => m.ref)).toEqual(['openai/x']);
    const refused = renderHook(() =>
      useAiProviders({ json: () => Promise.reject(Object.assign(new Error('no'), { status: 403 })) } as unknown as ApiClient),
    );
    await flush();
    expect(refused.result.current.status).toBeNull();
  });

  it('a refused custom provider keeps what was typed', async () => {
    const json = vi.fn(async (_path: string, init?: RequestInit) => {
      if (init?.method === 'PUT') throw new Error('That address does not answer.');
      return status;
    });
    const api = { json } as unknown as ApiClient;
    const { result } = renderHook(() => useAiProviders(api));
    await flush();
    act(() => {
      result.current.setAdding(true);
      result.current.setCustom({ label: 'Ollama', baseURL: 'http://ollama:11434/v1', models: 'qwen3:14b', key: 'k' });
    });
    await act(async () => void (await result.current.addCustom()));
    expect(result.current).toMatchObject({ adding: true, custom: { label: 'Ollama' } });
    expect(result.current.status?.settings.custom).toEqual([]);
    expect(json.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1);
    expect(said.error.mock.calls[0][0]).toBe('That address does not answer.');
  });
});

describe('small rules', () => {
  it('switches one Home Assistant tool, and every tool on is "all"', () => {
    const tools = ['on', 'off'].map((name) => ({ name, description: '', kind: 'write' as const }));
    expect(withHomeAssistantTool(tools, null, 'off', false)).toEqual(['on']);
    expect(withHomeAssistantTool(tools, ['on'], 'off', true)).toBeNull();
  });

  it('changes one person and leaves what the patch does not name', () => {
    const usage = { members: [{ userId: 'a', budgetCents: 5, readOnly: false }, { userId: 'b', budgetCents: null, readOnly: false }] } as unknown as Parameters<typeof withMemberLimit>[0];
    expect(withMemberLimit(usage, 'a', { readOnly: true }).members).toEqual([{ userId: 'a', budgetCents: 5, readOnly: true }, usage.members[1]]);
    expect(withMemberLimit(usage, 'a', { monthlyBudgetCents: null }).members[0]).toMatchObject({ budgetCents: null });
  });

  it('keeps a saved aisle order, drops unknown aisles and adds new ones last', () => {
    expect(mergedAisleOrder(['Dairy', 'Gone', 'Produce'], ['Produce', 'Dairy', 'Pets'])).toEqual(['Dairy', 'Produce', 'Pets']);
  });

  it('names the site of a link', () => {
    expect(siteName('https://www.bunnings.com.au/x?y=1')).toBe('bunnings.com.au');
    expect(siteName('bunnings.com.au/x')).toBe('bunnings.com.au');
    expect(siteName('not a link')).toBe('not a link');
  });
});
