'use client';

// Settings > Shopper on both apps: the price sources of this household's
// region, each with a switch.

import { useServerSetting } from '../../data/use-server-setting';
import { useModules } from '../../modules-store';
import type { createShopperApi } from './shopper-api';
import type { ShopperSourceInfo } from './shopper-parts';

type SourcesApi = Pick<ReturnType<typeof createShopperApi>, 'shopperSources' | 'setSourceEnabled'>;

export function useShopperSources(api: SourcesApi) {
  const { value: sources, failed, change } = useServerSetting<ShopperSourceInfo[]>(api.shopperSources);
  return {
    sources,
    failed: failed && !sources,
    canSwitch: useModules().server('shopper.source-switches'),
    toggle: (id: string, enabled: boolean) =>
      void change((all) => all.map((s) => (s.id === id ? { ...s, enabled } : s)), () => api.setSourceEnabled(id, enabled)),
  };
}
