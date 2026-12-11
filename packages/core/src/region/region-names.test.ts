import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURRENCY_BY_COUNTRY } from './currency-by-country';
import { REGION_NAMES_EN } from './region-names';
import { listRegions } from './index';
import { countryName } from '../modules/insurance/insurance';

describe('country names without Intl.DisplayNames (the phone)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names every country the currency table knows', () => {
    expect(Object.keys(CURRENCY_BY_COUNTRY).filter((id) => !REGION_NAMES_EN[id])).toEqual([]);
  });

  it('still says Israel, not IL, where Intl.DisplayNames is missing', () => {
    vi.stubGlobal('Intl', { ...Intl, DisplayNames: undefined });
    expect(countryName('IL')).toBe('Israel');
    expect(countryName('au')).toBe('Australia');
    expect(listRegions().find((r) => r.id === 'IL')?.name).toBe('Israel');
  });
});
