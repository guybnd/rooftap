// The phone's calls to /api/shopper (core createShopperApi). Its API client
// (lib/api-client.ts) signs them with the session's token.
import { createShopperApi } from '@homeup/core';
import { AI_TIMEOUT_MS, api } from '@/lib/api-client';

export const {
  lookupWant,
  addManualPrice,
  removeManualPrice,
  wantDeals,
  shopperSources,
  setSourceEnabled,
  lookupWhenSynced,
  startScout,
  scoutRun,
  watchScoutPick,
  sendScoutFollowUp,
  updateScoutRun,
} = createShopperApi((path, init) => api.fetch(path, init, { timeoutMs: AI_TIMEOUT_MS }));
