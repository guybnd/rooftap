'use client';

// The "Price drops to your target" row in Settings > Notifications, for both apps.

import { useModules } from '../../modules-store';
import type { UserSettings } from '../../types';
import { useUserSetting, type UserSettingSaver } from '../../use-user-setting';
import { priceAlertsOn } from './price-alert';

/** What the switch shows and does, or null where there is no Shopper or the server can't send it. */
export function usePriceAlertSwitch(settings: UserSettings | null | undefined, saver: UserSettingSaver) {
  const modules = useModules();
  const [on, setOn] = useUserSetting('price_alerts', priceAlertsOn(settings), saver);
  if (!modules.enabled.has('shopper') || !modules.server('shopper.price-alerts')) return null;
  return {
    title: 'Price drops to your target',
    description: 'Once each time something you watch gets there.',
    checked: on !== false,
    onChange: setOn,
  };
}
