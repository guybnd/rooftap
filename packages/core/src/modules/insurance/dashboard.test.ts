import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPolicy, type InsurancePolicy } from './insurance';
import { policiesByRelevance, policyCard, spendByKind, coverMap, coverSummary, insuranceCostLede, insuranceKpis, monthlyOutgoings, percentLabel, policyTable, policyTimeline } from './dashboard';
import { setAppLocaleRegion } from '../../locale';

// These labels are pinned to a US household; locale.test.ts covers how labels follow the region.
beforeAll(() => setAppLocaleRegion('US'));
afterAll(() => setAppLocaleRegion(null));

const TODAY = '2026-12-04';
let n = 0;
function policy(fields: Partial<InsurancePolicy>): InsurancePolicy {
  n++;
  return { ...buildPolicy({ id: `p${n}`, groupId: 'g', kind: fields.kind ?? 'other', createdBy: 'u1', inCosts: false, remind: false }), ...fields } as InsurancePolicy;
}

const health = policy({ kind: 'health', title: 'Health', provider: 'Northcare', premium_cents: 21632, premium_period: 'fortnight', excess_cents: 75000, renews_on: '2027-07-31', quotes: [{ provider: 'Lumen', cents: 20038, on: TODAY }] });
const car = policy({ kind: 'car', title: 'Car', provider: 'Roadwise', premium_cents: 50100, premium_period: 'year', renewal_premium_cents: 54800, excess_cents: 80000, renews_on: '2026-12-24', quotes: [{ provider: 'Kestrel', cents: 46200, on: TODAY }] });
const contents = policy({ kind: 'renters', title: 'Contents', provider: 'Harbour', premium_cents: 61000, premium_period: 'year', renewal_premium_cents: 66400, renews_on: '2027-10-28' });
const building = policy({ kind: 'home', title: 'Apartment', provider: 'Kesher', premium_cents: 180000, premium_period: 'year', currency: 'ILS', country: 'IL', status: 'to_check' });
const life = policy({ kind: 'mortgage_life', title: 'Mortgage life', provider: 'Kesher', premium_cents: 12000, premium_period: 'month', currency: 'ILS', country: 'IL', costs_cents: 5000, covered_user_ids: ['alex'] });
const ending = policy({ kind: 'supplementary_health', title: 'Private health', provider: 'Ofek', premium_cents: 9500, premium_period: 'month', currency: 'ILS', country: 'IL', status: 'cancelling', renews_on: '2027-01-31' });
const gone = policy({ kind: 'pet', title: 'Old pet', premium_cents: 1000, premium_period: 'month', status: 'cancelled' });
const rows = [health, car, contents, building, life, ending, gone];
const members = [
  { id: 'alex', name: 'Alex' },
  { id: 'sam', name: 'Sam' },
];

describe('insurance dashboard', () => {
  it('leads with a year on cover, the other currency in the caption', () => {
    const lede = insuranceCostLede(rows, 'AUD');
    expect(lede.label).toBe('a year on cover');
    expect(lede.value).toMatch(/6,735/);
    expect(lede.caption).toMatch(/4,380/);
    expect(lede.caption).toContain('6 policies');
    expect(lede.caption).toContain('1 to check');
    expect(lede.caption).toContain('1 cancelling');
  });

  it('keeps every total per currency and never counts cancelled policies', () => {
    const k = insuranceKpis(rows, 'AUD');
    expect(k.perMonth.map((t) => t.currency)).toEqual(['AUD', 'ILS']);
    expect(k.perMonth[1].cents).toBe(Math.round(180000 / 12) + 12000 + 9500);
    expect(k.excess).toEqual([{ currency: 'AUD', cents: 155000 }]);
    expect(k.excessPolicies).toBe(2);
  });

  it('weighs renewal letters against today, and only cheaper quotes count as savings', () => {
    const k = insuranceKpis(rows, 'AUD');
    expect(k.priceChange?.letters).toBe(2);
    expect(k.priceChange?.percent).toBeCloseTo(((54800 + 66400 - 50100 - 61000) / (50100 + 61000)) * 100, 0);
    expect(k.cheaperQuotes).toBe(2);
    expect(k.couldSave[0].cents).toBe((54800 - 46200) + (21632 - 20038) * 26);
    expect(percentLabel(8.94)).toBe('+8.9%');
    expect(percentLabel(-12.4)).toBe('-12%');
  });

  it('puts yearly premiums in their month, spreads the rest, and counts another currency only through what Costs uses', () => {
    const o = monthlyOutgoings(rows, 'AUD', TODAY);
    expect(o.months).toHaveLength(12);
    expect(o.usualCents).toBe(Math.round((21632 * 26) / 12) + 5000);
    const dec = o.months[0];
    expect(dec.next).toBe(true);
    expect(dec.cents).toBe(o.usualCents + 54800);
    expect(o.months.find((m) => m.month === '2027-10')!.cents).toBe(o.usualCents + 66400);
  });

  it('draws each held policy on the year, the next renewal marked', () => {
    const t = policyTimeline(rows, TODAY);
    expect(t.map((r) => r.policy.title)).not.toContain('Old pet');
    const carRow = t.find((r) => r.policy.id === car.id)!;
    expect(carRow.next).toBe(true);
    expect(carRow.markPct).toBeCloseTo((20 / 365) * 100, 0);
    expect(t.find((r) => r.policy.id === ending.id)!.label).toBe('ends Jan 31');
    expect(t.find((r) => r.policy.id === building.id)!.label).toBe('no date');
    expect(t.find((r) => r.policy.id === life.id)!.label).toBe('ongoing');
  });

  it('maps people and places against covers, with gaps the household can still fill', () => {
    const map = coverMap(rows, members, 'AU');
    const alex = map.rows.find((r) => r.key === 'person:alex')!;
    const sam = map.rows.find((r) => r.key === 'person:sam')!;
    const cell = (r: typeof alex, c: string) => r.cells.find((x) => x.column === c)!;
    expect(cell(alex, 'health').state).toBe('on');
    expect(cell(alex, 'life').label).toBe('Kesher');
    expect(cell(sam, 'life').state).toBe('gap');
    expect(cell(sam, 'car').state).toBe('none');
    const homes = map.rows.filter((r) => r.key.startsWith('home:'));
    expect(homes.map((r) => r.sub)).toEqual(['Australia', 'Israel']);
    expect(cell(homes[0], 'building').state).toBe('none');
    expect(cell(homes[1], 'building').state).toBe('check');
    expect(cell(homes[1], 'contents').state).toBe('gap');
    expect(map.sections.map((x) => x.title)).toEqual(['People', 'Places']);
    expect(map.sections[1].columns.map((c) => c.id)).toEqual(['building', 'contents', 'car']);
    expect(map.sections[0].rows[0].cells).toHaveLength(4);
    expect(coverSummary(map).caption).toMatch(/gaps: Life, Income, Travel, Contents/);
  });

  it('stops showing a gap once the household says it is not for them', () => {
    const skipLife = policy({ kind: 'life', status: 'skipped' });
    const map = coverMap([...rows, skipLife], members, 'AU');
    const sam = map.rows.find((r) => r.key === 'person:sam')!;
    expect(sam.cells.find((c) => c.column === 'life')!.state).toBe('none');
    expect(sam.cells.find((c) => c.column === 'income')!.state).toBe('none');
  });

  it('splits a year of premiums by kind of cover, per currency', () => {
    const spend = spendByKind(rows, 'AUD');
    expect(spend.map((g) => g.currency)).toEqual(['AUD', 'ILS']);
    expect(spend[0].kinds[0].label).toBe('Health');
    expect(spend[0].peakCents).toBe(21632 * 26);
  });

  it('groups the table per currency with subtotals, never hiding a held policy', () => {
    const groups = policyTable(rows, 'AUD', 'renews', 'AU', TODAY);
    expect(groups.map((g) => g.label)).toEqual(['Australia', 'Israel']);
    expect(groups.flatMap((g) => g.rows).length).toBe(6);
    const au = groups[0];
    expect(au.yearlyCents).toBe(21632 * 26 + 50100 + 61000);
    expect(au.rows.find((r) => r.policy.id === car.id)!.bestQuote?.provider).toBe('Kestrel');
    expect(au.rows.find((r) => r.policy.id === car.id)!.changePercent).toBe(9);
    const byYear = policyTable(rows, 'AUD', 'yearly', 'AU', TODAY)[0].rows.map((r) => r.policy.title);
    expect(byYear[0]).toBe('Health');
  });

  it('orders the item cards by what needs a look first, never dropping a held policy', () => {
    const order = policiesByRelevance(rows, 'AUD', TODAY).map((p) => p.title);
    expect(order).toHaveLength(6);
    expect(order[0]).toBe('Car');
    expect(order[1]).toBe('Apartment');
    expect(order[2]).toBe('Contents');
    expect(order[3]).toBe('Health');
    expect(order[4]).toBe('Private health');
  });

  it('builds the item card from the policy fields', () => {
    const card = policyCard({ ...health, starts_on: '2022-08-01' }, 'AUD', (id) => (id === 'alex' ? 'Alex' : id), TODAY);
    expect(card.price).toMatch(/216/);
    expect(card.priceCaption).toMatch(/a fortnight · .*5,624.* a year/);
    expect(card.lines.find((l) => l.label === 'Covers')?.value).toBe('Everyone');
    expect(card.lines.find((l) => l.label === 'Started')?.value).toBe('Aug 2022 · year 5');
    expect(card.lines.find((l) => l.label === 'Renews')?.value).toMatch(/^Jul 31 · in \d+ days$/);
    expect(card.quotes.map((q) => [q.provider, q.best])).toEqual([
      ['Northcare', false],
      ['Lumen', true],
    ]);
    const carCard = policyCard(car, 'AUD', (id) => id, TODAY);
    expect(carCard.lines.find((l) => l.label === 'Renewal price')).toMatchObject({ tone: 'up' });
    expect(carCard.lines.find((l) => l.label === 'Covers')).toBeUndefined();
  });
});
