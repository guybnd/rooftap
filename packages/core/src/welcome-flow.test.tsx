// @vitest-environment jsdom

// Which country a new home starts with. Every home is made with the default
// region, so a home outside Australia that skipped the address step had
// Australian dollars and shops (HOUP-1146).
import { act, renderHook } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ country: 'DE' as string | null, setGroupRegion: vi.fn(async () => null), setHomePlace: vi.fn(async () => null) }));
vi.mock('./first-run', async (real) => ({ ...(await real<object>()), deviceCountry: () => h.country }));
vi.mock('./data/group-admin', () => ({ renameGroup: async () => null, setGroupRegion: h.setGroupRegion, setHomePlace: h.setHomePlace }));
vi.mock('./modules-store', async (real) => ({
  ...(await real<object>()),
  useModulePicker: () => ({ open: true, step: 'where', chosen: new Set(), next: vi.fn(), dismiss: vi.fn() }),
  saveModuleChoices: async () => null,
}));

import { useWelcomeFlow, type WelcomeFlowInput } from './welcome-flow';

const flow = (group: Partial<NonNullable<WelcomeFlowInput['group']>> = {}, place: object = { lat: 0, lng: 0, label: 'Wien', country: 'AT' }) =>
  renderHook(() =>
    useWelcomeFlow({
      supabase: {} as SupabaseClient, group: { id: 'g', name: 'Home', home_address: null, region: 'AU', ...group }, isOwner: true, pendingInvitations: 0, userId: 'u',
      personName: 'Ava', memberCount: 1, platform: 'web', inviteOrigin: null, getJson: async () => ({ ok: true, status: 200, json: place }), locate: async () => null, refresh: vi.fn(), onError: vi.fn(),
    }),
  ).result;

describe('the country a new home starts with', () => {
  beforeEach(() => {
    h.country = 'DE';
    vi.clearAllMocks();
  });

  it.each(['pass', 'skip', 'advance'] as const)("is the device's when no address is given (%s), and the step says so", async (leave) => {
    const result = flow();
    expect(result.current.countryNote).toContain('Germany, in EUR');
    await act(async () => void (await result.current[leave]()));
    expect(h.setGroupRegion).toHaveBeenCalledExactlyOnceWith({}, 'g', 'DE');
  });

  it("is the address's when there is one", async () => {
    const result = flow();
    act(() => result.current.setAddress('Wien'));
    await act(() => result.current.advance());
    expect(h.setGroupRegion).not.toHaveBeenCalled();
    expect(h.setHomePlace).toHaveBeenCalledWith({}, 'g', expect.objectContaining({ region: 'AT' }));
  });

  it.each(['pass', 'skip'] as const)('stays the one of an address given a step earlier (%s), before this screen hears of the change', async (leave) => {
    const result = flow();
    act(() => result.current.setAddress('Wien'));
    await act(() => result.current.advance());
    expect(result.current.countryNote).toContain('Austria');
    await act(async () => void (await result.current[leave]()));
    expect(h.setGroupRegion).not.toHaveBeenCalled();
  });

  it.each([
    ['the device is there already', 'AU', {}],
    ['the device does not say', null, {}],
    ['somebody set another', 'DE', { region: 'IL' }],
    ['the home has an address', 'DE', { home_address: '1 Rose St' }],
  ])('stays as it is when %s', async (_why, country, group) => {
    h.country = country;
    const result = flow(group);
    await act(async () => result.current.pass());
    expect(h.setGroupRegion).not.toHaveBeenCalled();
  });
});
