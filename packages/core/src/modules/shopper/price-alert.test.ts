import { describe, expect, it } from 'vitest';
import { priceAlertsOn, targetAlert, targetAlertPerson, targetAlertText } from './price-alert';

const at = (best_cents: number | null, target_notified_cents: number | null = null, target_cents: number | null = 30000) => ({
  target_cents,
  best_cents,
  target_notified_cents,
});

describe('targetAlert', () => {
  it('sends on the drop to the target or under it, also from a first price', () => {
    expect(targetAlert(at(32000), at(28900))).toBe('send');
    expect(targetAlert(at(32000), at(30000))).toBe('send');
    expect(targetAlert(at(null), at(28900))).toBe('send');
  });

  it('says nothing more while the price stays under', () => {
    expect(targetAlert(at(28900), at(27900, 28900))).toBeNull();
    expect(targetAlert(at(28900), at(27900))).toBeNull();
  });

  it('is ready again once the price is back above', () => {
    expect(targetAlert(at(28900), at(31000, 28900))).toBe('reset');
    expect(targetAlert(at(28900), at(31000))).toBeNull();
    expect(targetAlert(at(31000), at(28900))).toBe('send');
  });

  it('does not repeat itself after a day with no price', () => {
    expect(targetAlert(at(28900), at(null, 28900))).toBeNull();
    expect(targetAlert(at(null), at(28900, 28900))).toBeNull();
  });

  it('goes by the target as it is now', () => {
    // Raised to above today's price: they can see it is already there.
    expect(targetAlert(at(28900, null, 25000), at(28900, null, 30000))).toBeNull();
    expect(targetAlert(at(28900), at(28900, null, null))).toBeNull();
  });
});

describe('targetAlertPerson', () => {
  it('is who set the target, or who added the item before that was kept', () => {
    expect(targetAlertPerson({ target_set_by: 'b', created_by: 'a', hidden_from: [] })).toBe('b');
    expect(targetAlertPerson({ created_by: 'a' })).toBe('a');
    expect(targetAlertPerson({ target_set_by: null, created_by: null })).toBeNull();
  });

  it('is nobody when the item is kept from them', () => {
    expect(targetAlertPerson({ target_set_by: 'b', created_by: 'a', hidden_from: ['b'] })).toBeNull();
  });
});

describe('targetAlertText', () => {
  const text = (title: string, best: number, target = 30000) => targetAlertText({ id: 'w1', title, best_cents: best, target_cents: target }, 'AUD');

  it("reads as the picked mock's notification and opens the item", () => {
    expect(text('Headphones', 28900)).toEqual({ title: 'Headphones are $289', body: 'Under your $300 target', url: '/shopper/w1', tag: 'price-w1' });
  });

  it('fits one thing, cents, and a price exactly at the target', () => {
    expect(text('Robot vacuum', 28950).title).toBe('Robot vacuum is $289.50');
    expect(text('iPhone 15 Plus', 28900).title).toBe('iPhone 15 Plus is $289');
    expect(text('Sony WH-1000XM5', 30000)).toMatchObject({ title: 'Sony WH-1000XM5 is $300', body: 'At your $300 target' });
  });
});

it('is on until someone turns it off', () => {
  expect([undefined, null, {}, { price_alerts: true }, { price_alerts: false }].map(priceAlertsOn)).toEqual([true, true, true, true, false]);
});
