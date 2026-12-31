// Settings > Health > Health data (HOUP-1225): a switch per kind, the last
// update, Update now and Disconnect, on a phone with Health Connect.
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderScreen } from './render-screen';
import { settle } from './tab-pages';

const phone = vi.hoisted(() => {
  const given = new Set<string>();
  return {
    given,
    refuse: false,
    phoneHealth: {
      name: 'Health Connect',
      status: vi.fn(async () => 'ready' as 'ready' | 'missing'),
      granted: vi.fn(async () => [...given]),
      ask: vi.fn(async (kinds: string[]) => {
        if (!phone.refuse) kinds.forEach((k) => given.add(k));
        return [...given];
      }),
      read: vi.fn(async () => ({ steps: [] })),
      open: vi.fn(),
      mayAddMeals: vi.fn(async () => false),
    },
  };
});
vi.mock('@/lib/device/phone-health', () => ({ phoneHealth: phone.phoneHealth }));

const { PhoneHealthSettings } = await import('../features/settings/panels/phone-health-settings');

afterEach(() => {
  cleanup();
  phone.given.clear();
  phone.refuse = false;
});

describe('Health data', () => {
  it('has a switch per kind and reads the phone once one is on', async () => {
    const r = await renderScreen(PhoneHealthSettings, { modules: ['health'] });
    await settle();
    for (const text of ['Health data', 'From Health Connect on this phone. Only you see it.', 'Workouts', 'Steps', 'Sleep']) expect(r.text()).toContain(text);
    expect(r.text()).not.toContain('Disconnect');
    expect(phone.phoneHealth.ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Steps'));
    await settle();
    expect(phone.phoneHealth.ask).toHaveBeenCalledWith(['steps']);
    expect(phone.phoneHealth.read).toHaveBeenCalledWith(['steps'], expect.any(Date));
    for (const text of ['Last update: just now', 'Update now', 'Disconnect']) expect(r.text()).toContain(text);
    expect(r.errors).toEqual([]);
  });

  it('shows the way to Health Connect when it says no, and when it is not there', async () => {
    phone.refuse = true;
    const r = await renderScreen(PhoneHealthSettings, { modules: ['health'] });
    await settle();
    fireEvent.click(screen.getByText('Sleep'));
    await settle();
    fireEvent.click(screen.getByText('Open Health Connect'));
    expect(phone.phoneHealth.open).toHaveBeenCalled();
    r.unmount();
    phone.phoneHealth.status.mockResolvedValueOnce('missing');
    const none = await renderScreen(PhoneHealthSettings, { modules: ['health'] });
    await settle();
    expect(none.text()).toContain('Get Health Connect');
    expect(none.text()).not.toContain('Sleep');
  });
});
