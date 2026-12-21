// Setup's rows draw again only when their own item changes (SetupItemCard on
// ui memoRow). Folding one room rebuilds the list, but the rows of the other
// rooms keep their props, so they draw nothing again. A card's comments hook
// counts its draws.
import { act, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';

const draws = vi.hoisted(() => new Map<string, number>());

vi.mock('@homeup/core', async (original) => {
  const m = (await original()) as typeof import('@homeup/core');
  return {
    ...m,
    useCommentsUnread: (...args: Parameters<typeof m.useCommentsUnread>) => {
      const id = String(args[3]);
      draws.set(id, (draws.get(id) ?? 0) + 1);
      return m.useCommentsUnread(...args);
    },
  };
});

const base = { status: 'needed', priority: 'high', created_by: ME, assigned_to: ME };
const ITEMS = [
  { ...base, id: 'bed-1', name: 'Curtains', room: 'Bedroom', sort_order: 0 },
  { ...base, id: 'bed-2', name: 'Lamp', room: 'Bedroom', sort_order: 1 },
  { ...base, id: 'kit-1', name: 'Kettle', room: 'Kitchen', sort_order: 0 },
];

describe('Setup rows', () => {
  it('folding one room leaves the other room’s rows undrawn', async () => {
    const { default: Screen } = await import('../app/(tabs)/setup/index');
    const r = await renderScreen(Screen, { tables: { setup_items: ITEMS }, modules: ['setup'] });
    expect(r.text()).toContain('Curtains');
    expect(r.text()).toContain('Kettle');
    draws.clear();
    const kitchen = [...r.container.querySelectorAll('[role="button"]')].find((el) => /^Kitchen/i.test(el.textContent ?? ''));
    expect(kitchen).toBeTruthy();
    await act(async () => {
      fireEvent.click(kitchen!);
    });
    expect(r.text()).not.toContain('Kettle');
    expect(draws.get('bed-1') ?? 0).toBe(0);
    expect(draws.get('bed-2') ?? 0).toBe(0);
    r.unmount();
  });
});
