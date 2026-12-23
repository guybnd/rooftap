// Shopper's calls to /api/shopper, for the web app and the phone. Prices land
// in the synced offer and snapshot stores: these calls only start the work and
// report how it went. Each app hands in its own API client.
import { overrideScoutRun } from '../../archive-undo';
import type { ShopperWant } from './shopper';
import type { ScoutBrief, ShopperPick, ShopperSearch } from './shopper-scout';
import type { ScoutMessage, ScoutThread } from './shopper-scout-thread';
import type { SourceDeal } from './shopper-sources';
import type { ShopperLookupResult, ShopperSourceInfo } from './shopper-parts';

/** A failed call, with the server's stable code when it sent one (HOUP-436's ai_* codes). */
export class ShopperApiError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly status: number,
  ) {
    super(message);
  }
}

/** `request`: the app's API client, with the longer wait that a call to an AI model needs. */
export function createShopperApi(request: (path: string, init?: RequestInit) => Promise<Response>) {
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await request(path, init);
    const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    if (!res.ok) throw new ShopperApiError(body.error ?? `Request failed (${res.status})`, body.code ?? null, res.status);
    return body as T;
  }

  function lookupWant(wantId: string): Promise<ShopperLookupResult> {
    return call('/api/shopper/lookup', { method: 'POST', body: JSON.stringify({ wantId }) });
  }

  function addManualPrice(input: { wantId: string; store: string; price_cents: number; url?: string | null }): Promise<void> {
    return call('/api/shopper/offers', { method: 'POST', body: JSON.stringify(input) });
  }

  function removeManualPrice(wantId: string, offerId: string): Promise<void> {
    return call(`/api/shopper/offers?wantId=${encodeURIComponent(wantId)}&offerId=${encodeURIComponent(offerId)}`, { method: 'DELETE' });
  }

  async function wantDeals(wantId: string): Promise<(SourceDeal & { source: string })[]> {
    return (await call<{ deals: (SourceDeal & { source: string })[] }>(`/api/shopper/deals?wantId=${encodeURIComponent(wantId)}`)).deals;
  }

  async function shopperSources(): Promise<ShopperSourceInfo[]> {
    return (await call<{ sources: ShopperSourceInfo[] }>('/api/shopper/sources')).sources;
  }

  /** Switches one source on or off for the household (Settings > Shopper). */
  function setSourceEnabled(id: string, enabled: boolean): Promise<void> {
    return call('/api/shopper/sources', { method: 'PUT', body: JSON.stringify({ id, enabled }) });
  }

  /**
   * Checks a want's prices once the server can see it. A want added offline or
   * a moment ago may not have synced yet, so a 'Not found' retries a few times
   * before giving up quietly; the daily check picks it up either way.
   */
  async function lookupWhenSynced(wantId: string, tries = 4): Promise<ShopperLookupResult | null> {
    for (let i = 0; i < tries; i++) {
      try {
        return await lookupWant(wantId);
      } catch (err) {
        if (!(err instanceof Error) || err.message !== 'Not found' || i === tries - 1) throw err;
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }
    }
    return null;
  }

  // HOUP-435: Scout. Starting a run answers at once; the research carries on
  // on the server and lands in the synced run and pick tables.

  /** `hiddenFrom`: members the search is kept from (a present for them). */
  async function startScout(id: string, brief: ScoutBrief, hiddenFrom: readonly string[] = []): Promise<ShopperSearch> {
    const body = { id, ...brief, ...(hiddenFrom.length ? { hidden_from: hiddenFrom } : {}) };
    return (await call<{ search: ShopperSearch }>('/api/shopper/scout', { method: 'POST', body: JSON.stringify(body) })).search;
  }

  function scoutRun(id: string): Promise<{ search: ShopperSearch | null; picks: ShopperPick[]; thread?: ScoutThread | null }> {
    return call(`/api/shopper/scout/${encodeURIComponent(id)}`);
  }

  /** Puts a pick on the watchlist and checks its prices; answers with the new item. */
  async function watchScoutPick(pickId: string): Promise<ShopperWant> {
    return (await call<{ want: ShopperWant }>(`/api/shopper/scout/picks/${encodeURIComponent(pickId)}`, { method: 'POST', body: JSON.stringify({ action: 'watch' }) })).want;
  }

  /**
   * A follow-up in a Scout thread: a question about the picks, or a change to
   * the search. Answers with the saved messages, and the new run when Scout
   * searched again.
   */
  function sendScoutFollowUp(threadId: string, text: string, pickId: string | null): Promise<{ messages: ScoutMessage[]; search?: ShopperSearch }> {
    return call(`/api/shopper/scout/${encodeURIComponent(threadId)}/messages`, { method: 'POST', body: JSON.stringify({ text, pick_id: pickId }) });
  }

  /**
   * Archives, deletes or restores a Scout search and the refined runs in its
   * thread. Shopper's lists show the change at once, before sync brings it.
   */
  async function updateScoutRun(id: string, patch: { archived?: boolean; deleted?: boolean }): Promise<void> {
    await call(`/api/shopper/scout/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
    overrideScoutRun(id, patch);
  }

  return { lookupWant, addManualPrice, removeManualPrice, wantDeals, shopperSources, setSourceEnabled, lookupWhenSynced, startScout, scoutRun, watchScoutPick, sendScoutFollowUp, updateScoutRun };
}
