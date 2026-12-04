import { describe, expect, it } from 'vitest';
import type { LoyaltyCard } from '../../types';
import { buildRewardPartner, buildRewardPerk, buildRewardScheme } from './rewards';
import { bestCardByShop, endsInLabel, perkAtStore, rewardsKpis, walletItemStats } from './rewards-dashboard';

const G = 'g1';
const TODAY = '2026-12-04';

function card(id: string, schemeId: string | null, extra: Partial<LoyaltyCard> = {}): LoyaltyCard {
  return { id, group_id: G, created_by: 'u1', name: id, number: '1', format: 'code128', scheme_id: schemeId, private: false, created_at: 'x', updated_at: 'x', deleted: false, ...extra };
}

const fly = buildRewardScheme({ id: 'fly', groupId: G, name: 'Flybuys' });
const ev = buildRewardScheme({ id: 'ev', groupId: G, name: 'Everyday' });
const nocard = buildRewardScheme({ id: 'nc', groupId: G, name: 'Chemist Club' });
const schemes = [fly, ev, nocard];
const partners = [
  buildRewardPartner({ id: 'coles', groupId: G, schemeId: 'fly', name: 'Coles', category: 'Groceries' }),
  buildRewardPartner({ id: 'kmart', groupId: G, schemeId: 'fly', name: 'Kmart', category: 'Home' }),
  buildRewardPartner({ id: 'woolies', groupId: G, schemeId: 'ev', name: 'Woolworths', category: 'Groceries' }),
  buildRewardPartner({ id: 'ampol', groupId: G, schemeId: 'ev', name: 'Ampol', category: 'Fuel' }),
  buildRewardPartner({ id: 'chem', groupId: G, schemeId: 'nc', name: 'Chemist', category: 'Pharmacy' }),
  buildRewardPartner({ id: 'web', groupId: G, schemeId: 'ev', name: 'Online', category: null }),
];
const perk = (id: string, schemeId: string, partnerId: string | null, kind: 'percent' | 'points', value: number, validUntil: string | null = null) => ({
  ...buildRewardPerk({ id, groupId: G, schemeId, partnerId, title: id, kind, value }),
  valid_until: validUntil,
});
const perks = [perk('2x', 'fly', 'coles', 'points', 2), perk('10off', 'ev', 'woolies', 'percent', 10, '2026-12-20'), perk('old', 'ev', 'ampol', 'percent', 50, '2026-11-01')];
const cards = [card('c-fly', 'fly'), card('c-ev', 'ev', { expires_on: '2026-12-28' })];

describe('walletItemStats', () => {
  it('names the best live perk, counts live perks and lists kinds of shop', () => {
    const s = walletItemStats(ev, partners, perks, TODAY);
    expect(s.best).toEqual({ title: '10off', where: 'Woolworths' });
    expect(s.livePerks).toBe(1);
    expect(s.shops).toEqual(['Fuel', 'Groceries']);
    expect(s.perkEndsInDays).toBe(16);
  });
  it('works for a card with no scheme', () => {
    expect(walletItemStats(null, partners, perks, TODAY)).toEqual({ best: null, livePerks: 0, shops: [], perkEndsInDays: null });
  });
});

describe('bestCardByShop', () => {
  it('picks the better perk per kind of shop and puts gaps last', () => {
    const rows = bestCardByShop({ cards, schemes, partners, perks, today: TODAY });
    expect(rows.map((r) => [r.shop, r.scheme?.name ?? null, r.perk?.id ?? null, r.store])).toEqual([
      ['Groceries', 'Everyday', '10off', 'Woolworths'],
      ['Fuel', 'Everyday', null, 'Ampol'],
      ['Home', 'Flybuys', null, 'Kmart'],
      ['Pharmacy', null, null, null],
    ]);
  });
});

describe('rewardsKpis', () => {
  it('counts live perks and finds what runs out next', () => {
    const k = rewardsKpis({ cards, schemes, perks, today: TODAY, cardName: (c) => c.name });
    expect(k).toEqual({ livePerks: 2, endingPerks: 1, next: { name: '10off', days: 16, what: 'perk' } });
  });
  it('labels days left', () => {
    expect([0, 1, 5].map(endsInLabel)).toEqual(['ends today', 'ends tomorrow', 'ends in 5 days']);
  });
});

describe('perkAtStore', () => {
  it('adds the store only when the title does not name it', () => {
    expect(perkAtStore('10% off', 'Coles')).toBe('10% off at Coles');
    expect(perkAtStore('10% off at Coles', 'Coles')).toBe('10% off at Coles');
    expect(perkAtStore('Free coffee', null)).toBe('Free coffee');
  });
});
