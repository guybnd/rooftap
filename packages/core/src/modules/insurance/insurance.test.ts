import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { arrangeRowActions } from '../../row-actions';
import {
  activePolicies,
  addYearISO,
  buildPolicy,
  cancelledPolicies,
  coveredLabel,
  currencyForPolicyCountry,
  insuranceYearTotals,
  premiumLabel,
  premiumShort,
  yearlyCents,
  yearTotalsLabel,
  buildSkippedCover,
  compareSites,
  COVER_SUGGESTIONS,
  coverGaps,
  gapsRow,
  insuranceLede,
  insuranceYearTotal,
  nextRenewal,
  parseMoneyInput,
  moneyInputValue,
  adoptableCostLines,
  policyMeta,
  policyRowMenu,
  renewalCard,
  renewalChange,
  renewalChecks,
  renewalPatch,
  renewalPhrase,
  renewalRibbon,
  sortPolicies,
  type InsurancePolicy,
} from './insurance';
import { setAppLocaleRegion } from '../../locale';

// These labels are pinned to a US household; locale.test.ts covers how labels follow the region.
beforeAll(() => setAppLocaleRegion('US'));
afterAll(() => setAppLocaleRegion(null));

const TODAY = '2026-11-29';

function policy(over: Partial<InsurancePolicy>): InsurancePolicy {
  return { ...buildPolicy({ id: 'p', groupId: 'g', kind: 'car', createdBy: 'me', inCosts: true, remind: true }), ...over };
}

const car = policy({ id: 'car', kind: 'car', title: 'Car', provider: 'Southline', premium_cents: 112000, renews_on: '2026-12-12' });
const home = policy({ id: 'home', kind: 'home_contents', title: 'Home and contents', provider: 'Harbour Mutual', premium_cents: 184000, renews_on: '2027-02-14' });
const health = policy({ id: 'health', kind: 'health', title: 'Health', premium_cents: 41200, premium_period: 'month' });

describe('insurance view', () => {
  it('sorts by renewal date, undated last', () => {
    expect(sortPolicies([health, home, car]).map((p) => p.id)).toEqual(['car', 'home', 'health']);
  });

  it('leads with the days to the next renewal', () => {
    expect(insuranceLede([home, car, health], 'AUD', TODAY)).toEqual({ value: 13, label: 'days to the next renewal', caption: 'Car with Southline', passed: false });
  });

  it('puts a passed renewal first, since it needs an answer', () => {
    const late = policy({ id: 'late', title: 'Pet', renews_on: '2026-11-20' });
    expect(nextRenewal([car, late], TODAY)?.id).toBe('late');
    expect(insuranceLede([car, late], 'AUD', TODAY)).toMatchObject({ value: 9, label: 'days past the renewal date', passed: true });
    expect(renewalCard([car, late], 'AUD', TODAY)?.passed).toBe(true);
  });

  it('never asks to renew a policy being cancelled: it says when it ends', () => {
    const ending = policy({ id: 'ending', renews_on: '2026-12-05', status: 'cancelling' });
    const kept = policy({ id: 'kept', renews_on: '2027-02-14' });
    expect(nextRenewal([ending, kept], TODAY)?.id).toBe('kept');
    expect(nextRenewal([ending], TODAY)).toBeNull();
    expect(renewalPhrase(ending, TODAY)).toMatch(/^ends /);
  });

  it('counts policies when nothing has a date', () => {
    expect(insuranceLede([health], 'AUD', TODAY)).toMatchObject({ value: 1, label: 'policy' });
    expect(insuranceLede([], 'AUD', TODAY)).toMatchObject({ value: 0, caption: 'Add your first policy' });
  });

  it('adds a year of premiums, monthly ones times twelve', () => {
    expect(insuranceYearTotal([car, home, health], 'AUD')).toBe(112000 + 184000 + 41200 * 12);
  });

  it('skips skipped and deleted rows', () => {
    const gone = policy({ id: 'gone', premium_cents: 99900, deleted: true });
    const skipped = policy({ id: 'skip', premium_cents: 99900, status: 'skipped' });
    expect(insuranceYearTotal([car, gone, skipped], 'AUD')).toBe(112000);
  });

  it('shows the renewal price and what it changes on the Now card', () => {
    const card = renewalCard([policy({ ...car, renewal_premium_cents: 132000 })], 'AUD', TODAY)!;
    expect(card.title).toBe('Car: $1,120 a year');
    expect(card.detail).toBe('Renewal price $1,320, up $200 (18%)');
    expect(card.renewLabel).toBe('Renew at $1,320');
    expect(renewalCard([car], 'AUD', TODAY)!.renewLabel).toBe('Renew as is');
  });

  it('renews a year on at the renewal price', () => {
    expect(renewalPatch(policy({ ...car, renewal_premium_cents: 132000 }), TODAY)).toEqual({ renews_on: '2027-12-12', premium_cents: 132000, renewal_premium_cents: null });
    // Renewing a long-passed date lands on the next one ahead.
    expect(renewalPatch(policy({ ...car, renews_on: '2024-03-01' }), TODAY).renews_on).toBe('2027-03-01');
    expect(addYearISO('2028-02-29')).toBe('2029-02-28');
  });

  it('puts yearly premiums in their month, monthly ones in the caption', () => {
    const r = renewalRibbon([car, home, health], 'AUD', TODAY);
    expect(r.months).toHaveLength(12);
    expect(r.months[0]).toMatchObject({ month: '2026-11', cents: 0 });
    expect(r.months[1]).toMatchObject({ month: '2026-12', cents: 112000, next: true });
    expect(r.months[3]).toMatchObject({ month: '2027-02', cents: 184000, next: false });
    expect(r.monthlyCents).toBe(41200);
  });

  it('reads a row as provider and when it renews', () => {
    expect(policyMeta(car, TODAY)).toBe('Southline · renews in 13 days');
    expect(policyMeta(home, TODAY)).toBe('Harbour Mutual · renews Feb 14');
    expect(policyMeta(health, TODAY)).toBe('monthly');
  });
});

describe('possible gaps', () => {
  it('suggests what is neither held nor skipped', () => {
    const skip = buildSkippedCover({ id: 's', groupId: 'g', cover: COVER_SUGGESTIONS.find((c) => c.id === 'health')!, createdBy: 'me' });
    const gaps = coverGaps([car, home, skip], 'AU');
    expect(gaps.map((g) => g.id)).toEqual(['life']);
    expect(gaps[0].note).toMatch(/super/);
    expect(gapsRow(gaps)).toEqual({ title: '1 possible gap', meta: 'Life or income' });
    expect(gapsRow([])).toBeNull();
  });

  it('counts renters contents as home cover', () => {
    expect(coverGaps([policy({ kind: 'renters' })]).map((g) => g.id)).not.toContain('home');
    // Cancelled, so nothing covers it; skipping it still takes it off the list.
    expect(coverGaps([policy({ kind: 'car', status: 'cancelled' })]).map((g) => g.id)).toContain('car');
    expect(coverGaps([policy({ kind: 'car', status: 'cancelled' }), policy({ id: 's', kind: 'car', status: 'skipped' })]).map((g) => g.id)).not.toContain('car');
  });
});

describe('renewal check', () => {
  it('lists what to check from the policy itself', () => {
    const checks = renewalChecks(policy({ ...car, renewal_premium_cents: 132000, excess_cents: 80000, quotes: [{ provider: 'Kestrel', cents: 98000, on: TODAY }] }), 'AUD');
    expect(checks[0]).toMatch(/up \$200 \(18%\)/);
    expect(checks.some((c) => c.includes('excess is $800'))).toBe(true);
    expect(checks.some((c) => c.includes('$980 from Kestrel'))).toBe(true);
  });

  it('asks for the letter before comparing when there is no new price', () => {
    expect(renewalChecks(car, 'AUD')[0]).toMatch(/renewal letter/);
    expect(renewalChange(car, 'AUD')).toBeNull();
  });

  it('offers the region’s compare sites for the kind, none elsewhere', () => {
    expect(compareSites('health', 'AU').map((s) => s.name)).toContain('privatehealth.gov.au');
    expect(compareSites('car', 'AU').map((s) => s.name)).not.toContain('privatehealth.gov.au');
    expect(compareSites('car', 'FR')).toEqual([]);
  });
});

describe('forms and menus', () => {
  it('reads money as typed', () => {
    expect(parseMoneyInput('$1,120.50')).toBe(112050);
    expect(parseMoneyInput('')).toBeNull();
    expect(moneyInputValue(112000)).toBe('1120');
    expect(moneyInputValue(112050)).toBe('1120.50');
  });

  it('offers renew and check prices only with a date', () => {
    const h = { onEdit: () => {}, onCheckPrices: () => {}, onRenew: () => {}, onDelete: () => {} };
    expect(arrangeRowActions(policyRowMenu(car, 'AUD', h).actions).flat().map((a) => a.id)).toEqual(['check', 'renew', 'edit', 'delete']);
    expect(arrangeRowActions(policyRowMenu(health, 'AUD', h).actions).flat().map((a) => a.id)).toEqual(['edit', 'delete']);
  });
});

describe('insurance in more than one country', () => {
  const aia = policy({ id: 'aia', kind: 'health', title: 'AIA Health', provider: 'AIA', premium_cents: 21632, premium_period: 'fortnight', renews_on: '2027-07-31' });
  const mortgage = policy({ id: 'mort', kind: 'mortgage_life', title: 'Mortgage life', provider: 'Max', premium_cents: 12000, premium_period: 'month', currency: 'ILS', country: 'IL' });
  const old = policy({ id: 'old', kind: 'health', title: 'Bupa', status: 'cancelled', premium_cents: 9000, premium_period: 'month', updated_at: '2026-11-01' });


  it('counts a fortnightly premium 26 times a year', () => {
    expect(yearlyCents(aia)).toBe(21632 * 26);
    expect(premiumLabel(aia, 'AUD')).toBe('$216 a fortnight');
  });

  it('keeps totals apart per currency, the household first', () => {
    expect(insuranceYearTotals([mortgage, aia, old], 'AUD')).toEqual([
      { currency: 'AUD', cents: 21632 * 26 },
      { currency: 'ILS', cents: 144000 },
    ]);
    expect(insuranceYearTotal([mortgage, aia], 'AUD')).toBe(21632 * 26);
    expect(yearTotalsLabel([mortgage, aia], 'AUD')).toBe('$5,624 and ₪1,440 a year');
  });

  it('shows money in the policy currency', () => {
    expect(premiumShort(mortgage, 'AUD')).toBe('₪120/mo');
  });

  it('keeps cancelled policies as history, out of the list and totals', () => {
    expect(activePolicies([aia, old]).map((p) => p.id)).toEqual(['aia']);
    expect(cancelledPolicies([aia, old]).map((p) => p.id)).toEqual(['old']);
  });

  it('names status and country on the row', () => {
    expect(policyMeta({ ...mortgage, status: 'to_check' }, TODAY, 'AU')).toBe('To check · Max · Israel · monthly');
    expect(policyMeta(aia, TODAY, 'AU')).toBe('AIA · renews Jul 31');
  });

  it('gives no compare sites for a country with none', () => {
    expect(compareSites('mortgage_life', 'IL')).toEqual([]);
  });

  it('turns a country into a currency only when it is not the household one', () => {
    expect(currencyForPolicyCountry('IL', 'AUD')).toBe('ILS');
    expect(currencyForPolicyCountry('AU', 'AUD')).toBeNull();
  });

  it('names who a policy covers', () => {
    const names: Record<string, string> = { u1: 'Guy', u2: 'Tegan' };
    expect(coveredLabel({ covered_user_ids: ['u1', 'u2'], covered_other: null }, (id) => names[id])).toBe('Guy and Tegan');
    expect(coveredLabel({ covered_user_ids: [], covered_other: null }, (id) => names[id])).toBeNull();
  });

  it('offers cancel and restore on the row menu', () => {
    const ids = (p: InsurancePolicy) => (policyRowMenu(p, 'AUD', { onSetStatus: () => {} }).actions.filter(Boolean) as { id: string }[]).map((a) => a.id);
    expect(ids(aia)).toEqual(['cancelled']);
    expect(ids(old)).toEqual(['active']);
  });
});

describe('the Now card and Costs lines', () => {
  it('asks about a renewal only when it is near or has passed', () => {
    expect(renewalCard([home], 'AUD', TODAY)).toBeNull();
    const card = renewalCard([car, home], 'AUD', TODAY)!;
    expect(card.policy.id).toBe('car');
    expect(card.eyebrow).toBe('Renews in 13 days');
    expect(card.detail).toBe('Check prices before it renews, or renew as is');
    // Ongoing cover with no renewal date never gets the card.
    expect(renewalCard([health], 'AUD', TODAY)).toBeNull();
  });

  it('offers the live lines a policy could take over, likely matches first', () => {
    const line = (id: string, name: string, provider: string | null, extra: Record<string, unknown> = {}) =>
      ({ id, name, provider, deleted: false, archived: false, ...extra }) as never;
    const lines = [
      line('netflix', 'Netflix', 'NETFLIX.COM'),
      line('aia', 'Life cover', 'AIA AUSTRALIA'),
      line('old', 'Old AIA', 'AIA', { archived: true }),
      line('taken', 'AIA spare', 'AIA'),
    ];
    const other = policy({ id: 'other', cost_item_id: 'taken' });
    const got = adoptableCostLines({ id: 'new', provider: 'AIA', title: 'Life' }, lines, [other]);
    expect(got.map((g) => [g.line.id, g.match])).toEqual([
      ['aia', true],
      ['netflix', false],
    ]);
  });
});

