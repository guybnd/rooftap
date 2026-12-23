"use client";

// The web app's calls to /api/shopper (core createShopperApi).
import { createShopperApi } from "@homeup/core";
import { api } from "@/lib/api-client";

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
} = createShopperApi((path, init) =>
  api.fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } }, { timeoutMs: 70_000 }),
);
