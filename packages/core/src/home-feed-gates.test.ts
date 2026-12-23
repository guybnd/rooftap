import { describe, expect, it } from 'vitest';
import { homeFeedGates } from './hero';

const allOn = { feature: () => true, isEnabled: () => true };

describe('homeFeedGates', () => {
  it('shows every source with nothing hidden and every module on', () => {
    const { reminders, ...gates } = homeFeedGates([], allOn);
    expect(Object.values(gates).every(Boolean)).toBe(true);
    expect(Object.values(reminders).every(Boolean)).toBe(true);
  });

  it('drops only the sources of a hidden section', () => {
    const gates = homeFeedGates(['search', 'costs'], allOn);
    expect(gates.search).toBe(false);
    expect(gates.viewings).toBe(false);
    expect(gates.costs).toBe(false);
    expect(gates.tasks).toBe(true);
    expect(gates.reminders).toMatchObject({ costs: false, documents: true });
    // One object per answer, so a screen can list it in a memo's dependencies.
    expect(homeFeedGates(['costs'], allOn).reminders).toBe(gates.reminders);
  });

  it('follows the module features and the home-care module', () => {
    const gates = homeFeedGates([], { feature: (id) => id !== 'hub.events', isEnabled: (id) => id !== 'home-care' });
    expect(gates.events).toBe(false);
    expect(gates.reminders['home-care']).toBe(false);
    expect(gates.tasks).toBe(true);
  });
});
