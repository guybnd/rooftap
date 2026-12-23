// The phone's calls to /api/shopper (core createShopperApi). Its API client
// (lib/api-client.ts) signs them with the session's token.
import { createShopperApi, AI_TIMEOUT_MS } from '@homeup/core';
import { api } from '@/lib/api-client';

export const shopperApi = createShopperApi((path, init) => api.fetch(path, init, { timeoutMs: AI_TIMEOUT_MS }));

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
} = shopperApi;
