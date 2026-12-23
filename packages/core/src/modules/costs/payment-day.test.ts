import { describe, expect, it } from 'vitest';
import { actualsSinceOf, costActuals, dayRows, ledgerRows, paymentMonth, statementInstant, type BankTransaction } from './up-bank';

// Which day and month a payment belongs to.

function payment(overrides: Partial<BankTransaction>): BankTransaction {
  return {
    id: 't', group_id: 'g', user_id: 'u', source: 'up', external_id: 'e', account_id: 'a', account_name: 'Spending', description: 'Cafe',
    message: null, amount_cents: -1_000, currency: 'AUD', category: null, parent_category: null, status: 'SETTLED', is_transfer: false,
    occurred_at: '2026-10-10T01:00:00Z', settled_at: null, cost_item_id: 'c1', ...overrides,
  } as BankTransaction;
}

const lastDays = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, i + 1, 0)).toISOString().slice(0, 10));

describe('a payment made late on the last day of the month', () => {
  // 31 July 2026, 11:30 pm in Melbourne (UTC+10). In December its clock is at UTC+11.
  const late = payment({ occurred_at: '2026-07-31T13:30:00Z' });

  it('stays in its month when it is read after the clocks changed', () => {
    const zone = 'Australia/Melbourne';
    expect(ledgerRows([late], zone).map((r) => r.month)).toEqual(['2026-07']);
    expect(costActuals([late], zone).map((r) => r.month)).toEqual(['2026-07']);
    expect(dayRows([late], '2026-07-01', zone).map((r) => r.day)).toEqual(['2026-07-31']);
    expect(actualsSinceOf([late], zone)).toBe('2026-08');
  });

  it('still takes the minutes an older app sends', () => {
    expect(ledgerRows([late], -600).map((r) => r.month)).toEqual(['2026-07']);
  });
});

describe('a payment from a bank statement', () => {
  it.each(['Pacific/Auckland', 'Pacific/Honolulu', 'Australia/Perth', 'America/New_York'])('stays on its date in %s, on the last day of every month', (zone) => {
    for (const date of lastDays) {
      const row = payment({ source: 'csv', occurred_at: statementInstant(date) });
      expect(paymentMonth(row, zone)).toBe(date.slice(0, 7));
      expect(dayRows([row], '2026-01-01', zone)[0].day).toBe(date);
      // A list drawn on the device's own clock reads the instant itself.
      expect(paymentMonth({ occurred_at: row.occurred_at }, zone)).toBe(date.slice(0, 7));
    }
  });

  it('keeps its date when it was stored at midday UTC by an older server', () => {
    expect(ledgerRows([payment({ source: 'csv', occurred_at: '2026-12-31T12:00:00.000Z' })], 'Pacific/Auckland')[0].month).toBe('2026-12');
  });
});
