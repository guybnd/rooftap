// @vitest-environment jsdom
// The Map page opens on something to see: the listings when no viewing is
// coming, the itinerary when one is, and both tabs are always there.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { observable } from "@legendapp/state";
import { afterEach, expect, it, vi } from "vitest";

const stores = vi.hoisted(() => ({}) as Record<string, unknown>);
vi.mock("@homeup/core", async (original) => ({
  ...(await original<object>()),
  apartments$: () => stores.listings,
  appointments$: () => stores.viewings,
  apartmentChecklistItems$: () => stores.none,
  apartmentChecklistResponses$: () => stores.none,
  useReconnectSync: () => {},
  useToday: () => "2026-12-23",
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/data-cache", () => ({ useDataCache: () => ({ group: { id: "g" }, loading: false, refresh: async () => {} }) }));
vi.mock("@/components/map-view-lazy", () => ({ MapViewLazy: ({ apartments }: { apartments: unknown[] }) => <p>map of {apartments.length}</p> }));
vi.mock("@/components/itinerary-map-lazy", () => ({ ItineraryMapLazy: () => <p>itinerary</p> }));

import MapPage from "./page";

afterEach(cleanup);

function open(viewings: object) {
  stores.none = observable({});
  stores.listings = observable({ a: { id: "a", address: "4 Rose St", deleted: false } });
  stores.viewings = observable(viewings);
  render(<MapPage />);
}

it("opens on the listings when no viewing is coming, with the itinerary one tap away", () => {
  open({});
  expect(screen.getByText("map of 1")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Daily Itinerary" }));
  expect(screen.getByText("itinerary")).toBeTruthy();
});

it("opens on the itinerary when a viewing is coming, unless its listing was deleted", () => {
  const at = "2026-12-27T01:00:00Z";
  open({ v: { id: "v", apartment_id: "a", status: "scheduled", scheduled_at: at, deleted: false } });
  expect(screen.getByText("itinerary")).toBeTruthy();
  cleanup();
  open({ v: { id: "v", apartment_id: "gone", status: "scheduled", scheduled_at: at, deleted: false } });
  expect(screen.getByText("map of 1")).toBeTruthy();
});
