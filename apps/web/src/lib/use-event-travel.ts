"use client";

import { useLegTravelMinutes, type EventLeg } from "@homeup/core";
import { eventLookups } from "@/lib/event-lookups";

/** Travel minutes for a leg between two events (core event-legs.ts): undefined while loading, null when there is no answer. */
export function useLegTravel(leg: EventLeg | null): number | null | undefined {
  return useLegTravelMinutes(eventLookups, leg);
}
