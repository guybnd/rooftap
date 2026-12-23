import { describe, expect, it } from 'vitest';
import { buildGiftIdea, buildOccasion, buildWishlistItem, inDaysLabel, type MemberProfileMap } from './occasions';
import { occasionPeople, occasionsKpis, occasionsRibbon } from './occasions-dashboard';

const ME = 'u-me';
const TEGAN = 'u-tegan';
const profiles: MemberProfileMap = {
  [ME]: { email: 'me@x.com', name: 'Guy B', avatar: null },
  [TEGAN]: { email: 't@x.com', name: 'Tegan Smith', avatar: null },
};
const TODAY = '2026-12-04';
const mum = buildOccasion({ id: 'mum', groupId: 'g', title: "Mum's birthday", kind: 'birthday', date: '1960-12-13', personName: 'Mum', budgetCents: 25000, createdBy: ME });
const tegan = buildOccasion({ id: 'teg', groupId: 'g', title: "Tegan's birthday", kind: 'birthday', date: '1990-12-20', personId: TEGAN, budgetCents: 15000, createdBy: ME });
const xmas = buildOccasion({ id: 'xmas', groupId: 'g', title: 'Christmas', kind: 'holiday', date: '2000-12-25', createdBy: ME });
const mine = buildOccasion({ id: 'me', groupId: 'g', title: 'My birthday', kind: 'birthday', date: '1988-01-10', personId: ME, createdBy: TEGAN });
const later = buildOccasion({ id: 'anni', groupId: 'g', title: 'Anniversary', kind: 'anniversary', date: '2015-06-01', createdBy: ME });
const occasions = [mum, tegan, xmas, mine, later];
const ideas = [
  buildGiftIdea({ id: 'i1', groupId: 'g', title: 'Fig', occasionId: 'mum', status: 'bought', priceCents: 4000, hiddenFrom: [], createdBy: ME }),
  buildGiftIdea({ id: 'i2', groupId: 'g', title: 'Lunch', occasionId: 'mum', status: 'booked', priceCents: 14000, hiddenFrom: [], createdBy: ME }),
  buildGiftIdea({ id: 'i3', groupId: 'g', title: 'Book', occasionId: 'mum', status: 'idea', priceCents: 3000, hiddenFrom: [], createdBy: ME }),
  buildGiftIdea({ id: 'i4', groupId: 'g', title: 'Scarf', occasionId: 'teg', status: 'idea', hiddenFrom: [TEGAN], createdBy: ME, wishlistItemId: 'w1' }),
];
const wishlist = [
  buildWishlistItem({ id: 'w1', groupId: 'g', userId: TEGAN, title: 'Scarf' }),
  buildWishlistItem({ id: 'w2', groupId: 'g', userId: TEGAN, title: 'Lamp' }),
  buildWishlistItem({ id: 'w3', groupId: 'g', userId: ME, title: 'Pens' }),
];

describe('occasionsKpis', () => {
  it('counts what is coming, spend against budget, days with no gift and open wishes', () => {
    const k = occasionsKpis({ occasions, ideas, wishlist, me: ME, today: TODAY });
    expect(k.soon).toBe(4);
    expect(k.thisMonth).toBe(3);
    expect(k.spentCents).toBe(18000);
    expect(k.budgetCents).toBe(40000);
    expect(k.noGift.map((o) => o.id)).toEqual(['teg', 'xmas']);
    expect(k.openWishes).toBe(1);
  });
});

describe("last year's gifts (HOUP-1150)", () => {
  it('leave the birthday without a gift and its budget unspent', () => {
    const settled = ideas.map((i) => ({ ...i, settled_on: i.status === 'idea' ? null : '2025-12-01' }));
    const input = { occasions, ideas: settled, wishlist, me: ME, today: TODAY };
    expect(occasionsKpis(input)).toMatchObject({ spentCents: 0, noGift: [{ id: 'mum' }, { id: 'teg' }, { id: 'xmas' }] });
    expect(occasionPeople({ ...input, profiles })[0]).toMatchObject({ spentCents: 0, gifts: [{ title: 'Book' }] });
  });
});

describe('occasionsRibbon', () => {
  it('puts each occasion along the year from the first of this month', () => {
    const { marks, months } = occasionsRibbon(occasions, TODAY);
    expect(months[0]).toBe(12);
    expect(months[11]).toBe(11);
    expect(marks.map((m) => m.occasion.id)).toEqual(['mum', 'teg', 'xmas', 'me', 'anni']);
    expect(marks[0].next).toBe(true);
    expect(marks[0].at).toBeCloseTo(12 / 365, 2);
    expect(marks.map((m) => m.named)).toEqual([true, false, false, false, true]);
  });
});

describe('occasionPeople', () => {
  it('gives one card per person, with gifts settled first and none on your own day', () => {
    const cards = occasionPeople({ occasions, ideas, wishlist, me: ME, profiles, today: TODAY });
    expect(cards.map((c) => c.name)).toEqual(['Mum', 'Tegan', 'Christmas', 'You', 'Anniversary']);
    expect(cards[0]).toMatchObject({ spentCents: 18000, budgetCents: 25000, days: 9, wishes: null });
    expect(cards[0].gifts.map((g) => g.status)).toEqual(['bought', 'booked', 'idea']);
    expect(cards[1].wishes).toBe(1);
    expect(cards[3]).toMatchObject({ own: true, gifts: [] });
  });
  it('labels days', () => {
    expect([0, 1, 9].map(inDaysLabel)).toEqual(['today', 'tomorrow', 'in 9 days']);
  });
});
