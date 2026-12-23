import { describe, expect, it, vi } from 'vitest';
import { buildGiftIdea, buildOccasion, buildWishlistItem, type MemberProfileMap } from './occasions';
import {
  giftBudgetMeter,
  giftIdeaCardView,
  giftIdeaRowMenu,
  ideaForLabel,
  previewRows,
  ideaRowMeta,
  nextOccasion,
  occasionFocusView,
  occasionsLede,
  othersWishlists,
  pastGiftsLine,
  wishMeta,
  wishTakenLabel,
} from './occasions-view';

const ME = 'u-me';
const TEGAN = 'u-tegan';
const profiles: MemberProfileMap = {
  [ME]: { email: 'me@x.com', name: 'Guy B', avatar: null },
  [TEGAN]: { email: 't@x.com', name: 'Tegan Smith', avatar: null },
};
const TODAY = '2026-10-23';

const birthday = buildOccasion({ id: 'o1', groupId: 'g', title: "Tegan's birthday", kind: 'birthday', date: '1990-10-25', personId: TEGAN, createdBy: ME });
const past = buildOccasion({ id: 'o0', groupId: 'g', title: 'Party', kind: 'other', date: '2026-01-01', repeats: false, createdBy: ME });
const mine = buildOccasion({ id: 'o2', groupId: 'g', title: 'Guy birthday', kind: 'birthday', date: '1988-10-23', personId: ME, createdBy: TEGAN });

describe('occasionsLede', () => {
  it('counts days to the next occasion', () => {
    const next = nextOccasion([past, birthday], TODAY);
    expect(next?.id).toBe('o1');
    expect(occasionsLede(next, 2, TODAY, ME)).toEqual({ value: 2, label: 'days', caption: expect.stringMatching(/^Tegan's birthday · /) });
  });

  it('says Today and reads your own birthday as yours', () => {
    expect(occasionsLede(mine, 1, TODAY, ME)).toMatchObject({ value: 'Today', label: undefined, caption: expect.stringMatching(/^Your birthday · /) });
  });

  it('counts the occasions when nothing is coming up', () => {
    expect(occasionsLede(nextOccasion([past], TODAY), 1, TODAY, ME)).toEqual({ value: 1, label: 'occasion', caption: 'Nothing coming up' });
  });
});

describe('wishlists', () => {
  it('groups other members, skipping yours', () => {
    const w = (id: string, user: string) => buildWishlistItem({ id, groupId: 'g', userId: user, title: id });
    expect(othersWishlists([w('a', TEGAN), w('b', ME), w('c', TEGAN), w('d', 'u-sam')], ME).map(([u, items]) => [u, items.map((i) => i.id)])).toEqual([
      [TEGAN, ['a', 'c']],
      ['u-sam', ['d']],
    ]);
  });

  it('describes a wish and who is getting it', () => {
    expect(wishMeta({ price_cents: null, notes: 'Size 8' })).toBe('Size 8');
    expect(wishMeta({ price_cents: 1000, notes: 'Blue' })).toMatch(/10.* · Blue$/);
    expect(wishTakenLabel({ created_by: ME }, ME, profiles)).toBe("You're getting it");
    expect(wishTakenLabel({ created_by: TEGAN }, ME, profiles)).toBe('Tegan is getting it');
  });
});

describe('occasionFocusView', () => {
  const idea = (id: string, extra: Partial<Parameters<typeof buildGiftIdea>[0]> = {}) =>
    buildGiftIdea({ id, groupId: 'g', title: id, occasionId: 'o1', forUserId: TEGAN, hiddenFrom: [TEGAN], createdBy: ME, ...extra });

  it('heads the list with who it is kept from when every idea is', () => {
    const view = occasionFocusView(birthday, [idea('a'), idea('b'), idea('other', { occasionId: 'o9' })], ME, profiles, TODAY);
    expect(view).toMatchObject({ own: false, allKept: true, heading: 'Ideas for Tegan', budget: null, past: [] });
    expect(view.line).toMatch(/^In \d+ days, no gift yet · kept from Tegan$/);
    expect(view.ideas.map((i) => i.id)).toEqual(['a', 'b']);
    expect(ideaRowMeta(view.ideas[0], birthday, profiles, true)).not.toMatch(/Kept from/);
  });

  it('adds the budget, and names each idea kept when not all are', () => {
    const withBudget = { ...birthday, budget_cents: 5000 };
    const view = occasionFocusView(withBudget, [idea('a'), idea('b', { hiddenFrom: [] })], ME, profiles, TODAY);
    expect(view.allKept).toBe(false);
    expect(view.budget).toBe('$0 of $50');
    expect(ideaRowMeta(view.ideas[0], withBudget, profiles, false)).toMatch(/Kept from Tegan$/);
  });

  it('keeps your own day to a title', () => {
    expect(occasionFocusView(mine, [], ME, profiles, TODAY)).toMatchObject({ own: true, heading: 'Your birthday' });
  });

  it('names who an idea is for only when it is someone else', () => {
    expect(ideaForLabel(idea('a'), birthday, profiles)).toBeNull();
    expect(ideaForLabel(idea('b', { forUserId: null, forName: 'Mum' }), birthday, profiles)).toBe('for Mum');
  });
});

describe('the occasion after its day (HOUP-1150)', () => {
  const mum = buildOccasion({ id: 'mum', groupId: 'g', title: "Mum's birthday", kind: 'birthday', date: '1960-10-21', personName: 'Mum', budgetCents: 25000, createdBy: ME });
  const fig = { ...buildGiftIdea({ id: 'fig', groupId: 'g', title: 'Fiddle leaf fig', occasionId: 'mum', status: 'bought', priceCents: 18000, hiddenFrom: [], createdBy: ME }), settled_on: '2026-10-10' };

  it('starts the next year at nothing, with the gift under Last year', () => {
    const view = occasionFocusView(mum, [fig], ME, profiles, TODAY);
    expect(view).toMatchObject({ title: "Mum's birthday", line: 'In 363 days, no gift yet', budget: '$0 of $250', ideas: [] });
    expect(view.past).toMatchObject([{ label: 'Last year', spentCents: 18000 }]);
    expect(pastGiftsLine(view.past[0])).toBe('Fiddle leaf fig');
    expect(giftBudgetMeter(fig, mum, [fig], TODAY)).toBeNull();
  });

  it('counts it on the day', () => {
    expect(occasionFocusView(mum, [fig], ME, profiles, '2026-10-21')).toMatchObject({ line: 'Today', budget: '$180 of $250', past: [] });
  });

  it("never lists last year's gifts on your own day", () => {
    const own = { ...mum, person_id: ME };
    expect(occasionFocusView(own, [fig], ME, profiles, TODAY).past).toEqual([]);
  });
});

describe('gift idea card', () => {
  const budgeted = buildOccasion({ id: 'o3', groupId: 'g', title: "Tegan's birthday", kind: 'birthday', date: '1990-11-09', personId: TEGAN, budgetCents: 20000, createdBy: ME });
  const robe = { ...buildGiftIdea({ id: 'i1', groupId: 'g', title: 'Linen robe', occasionId: 'o3', forUserId: TEGAN, priceCents: 8900, hiddenFrom: [TEGAN], createdBy: ME }), status: 'watching' as const };
  const tickets = buildGiftIdea({ id: 'i2', groupId: 'g', title: 'Concert tickets', occasionId: 'o3', forUserId: TEGAN, status: 'bought', priceCents: 5000, hiddenFrom: [TEGAN], createdBy: ME });

  it('meters the other bought gifts with this idea on top', () => {
    const meter = giftBudgetMeter(robe, budgeted, [robe, tickets], TODAY);
    expect(meter).toMatchObject({ bought: 5000, thisIdea: 8900, total: 13900, over: false, boughtShare: 0.25 });
    expect(meter?.legend.map((l) => l.label)).toEqual(['Bought $50', 'This idea $89']);
    expect(giftBudgetMeter({ ...robe, status: 'bought' }, budgeted, [robe, tickets], TODAY)).toMatchObject({ bought: 13900, thisIdea: 0 });
    expect(giftBudgetMeter(robe, birthday, [robe], TODAY)).toBeNull();
  });

  it('says who and when without naming them twice, and what the watch found', () => {
    const view = giftIdeaCardView({ idea: robe, occasion: budgeted, ideas: [robe, tickets], want: { best_cents: 7900, best_store: 'The Iconic' }, me: ME, profiles, today: TODAY });
    expect(view.context).toBe('For Tegan · Birthday in 17 days');
    expect(view.price).toBe('$89');
    expect(view.kept).toBe('Kept from Tegan');
    expect(view.bestPrice).toBe('$79 at The Iconic');
    expect(view.bestHint).toBe('$10 under your price');
    expect(view.fromWishlist).toBeNull();
  });

  it('builds a row menu that marks it bought and back', () => {
    const onStatus = vi.fn();
    const menu = giftIdeaRowMenu(robe, { onStatus, onEdit: () => {}, onRemove: () => {} });
    const bought = menu.actions.find((a) => a && a.id === 'bought');
    (bought as { run: () => void }).run();
    expect(onStatus).toHaveBeenCalledWith('bought');
    const back = giftIdeaRowMenu(tickets, { onStatus }).actions.find((a) => a && a.id === 'unbuy');
    (back as { run: () => void }).run();
    expect(onStatus).toHaveBeenLastCalledWith('idea');
  });
});

describe('previewRows', () => {
  it('folds a long list and never hides a single row behind Show all', () => {
    expect(previewRows([1, 2, 3, 4, 5, 6], 4, false)).toEqual({ shown: [1, 2, 3, 4], more: 2 });
    expect(previewRows([1, 2, 3, 4, 5], 4, false)).toEqual({ shown: [1, 2, 3, 4, 5], more: 0 });
    expect(previewRows([1, 2, 3, 4, 5, 6], 4, true).more).toBe(0);
  });
});
