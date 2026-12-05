import { describe, expect, it } from 'vitest';
import { foldBarCategories, type BarSegment } from './cost-month-view';

const seg = (category: BarSegment['category'], cents: number): BarSegment => ({ key: String(category), category, cents, label: '', shade: 0 });

describe('foldBarCategories', () => {
  it('keeps the two biggest categories and folds the rest', () => {
    const out = foldBarCategories([
      { segments: [seg('rent', 2000), seg('internet', 100), seg('pets', 50)] },
      { segments: [seg('rent', 2000), seg('grocery_estimate', 900), seg('pets', 60)] },
    ]);
    expect(out.kept).toEqual(['rent', 'grocery_estimate']);
    expect(out.bars[0]).toEqual([{ category: 'rent', cents: 2000 }, { category: 'rest', cents: 150 }]);
    expect(out.bars[1]).toEqual([{ category: 'rent', cents: 2000 }, { category: 'grocery_estimate', cents: 900 }, { category: 'rest', cents: 60 }]);
  });
});
