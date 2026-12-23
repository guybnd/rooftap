"use client";

import { api } from "@/lib/api-client";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useDataCache } from "@/lib/data-cache";
import { scoreApartments, useViewings, apartments$, appointments$, apartmentChecklistItems$, apartmentChecklistResponses$, useReconnectSync, useToday } from '@homeup/core';
import { MapViewLazy } from "@/components/map-view-lazy";
import { ItineraryMapLazy } from "@/components/itinerary-map-lazy";
import MapLoading from "./loading";
import { Button } from "@/components/ui/button";
import { MapPin, Loader2 } from "@/components/ui/icons";
import { useRows } from '@homeup/core';

type MapTab = "all" | "itinerary";

export default function MapPageWrapper() {
  return (
    <Suspense fallback={<MapLoading />}>
      <MapPage />
    </Suspense>
  );
}

function MapPage() {
  const searchParams = useSearchParams();
  const dateParam = searchParams.get("date") || undefined;
  const { group, loading, refresh } = useDataCache();

  const apts$ = apartments$(group?.id);
  const appts$ = appointments$(group?.id);
  const checklistItemsStore$ = apartmentChecklistItems$(group?.id);
  const checklistResponsesStore$ = apartmentChecklistResponses$(group?.id);
  useReconnectSync(apts$);
  useReconnectSync(appts$);
  useReconnectSync(checklistItemsStore$);
  useReconnectSync(checklistResponsesStore$);

  const rawApartments = useRows(apts$);
  const appointments = useViewings(useRows(appts$), rawApartments);
  const checklistItems = useRows(checklistItemsStore$);
  const responses = useRows(checklistResponsesStore$);

  const apartments = useMemo(() => scoreApartments(rawApartments, checklistItems, responses), [rawApartments, checklistItems, responses]);

  const [pickedTab, setTab] = useState<MapTab | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<string | null>(null);

  const missingCoords = apartments.filter((a) => a.lat == null || a.lng == null).length;

  const today = useToday();
  const hasFutureAppointments = useMemo(() => {
    return appointments.some((a) => {
      const d = new Date(a.scheduled_at);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return a.status === "scheduled" && dateStr >= today;
    });
  }, [appointments, today]);

  // With nothing coming up the itinerary is empty, so the listings show first.
  const tab = pickedTab ?? (dateParam || hasFutureAppointments ? "itinerary" : "all");

  const handleBackfill = async () => {
    setBackfilling(true);
    setBackfillResult(null);
    try {
      const res = await api.fetch("/api/geocode-backfill", { method: "POST" }, { timeoutMs: null });
      const data = await res.json();
      if (!res.ok) {
        setBackfillResult(data.error ?? "That didn't work. Try again.");
        return;
      }
      setBackfillResult(`${data.updated} located${data.failed > 0 ? `, ${data.failed} failed` : ""}`);
      if (data.updated > 0) await refresh();
    } finally {
      setBackfilling(false);
    }
  };

  if (loading) return <MapLoading />;

  return (
    <main className="p-4 sm:p-8 max-w-7xl mx-auto">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Map View</h1>
          <p className="text-muted-foreground mt-1">
            {tab === "all"
              ? "Your apartments displayed on a map with score-colored markers"
              : "Daily viewing itinerary with route and travel times"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {missingCoords > 0 && tab === "all" && (
            <div className="flex flex-col items-end gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={handleBackfill}
                disabled={backfilling}
              >
                {backfilling ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <MapPin className="h-4 w-4 mr-1.5" />
                )}
                {backfilling ? "Geocoding..." : `Geocode ${missingCoords} missing`}
              </Button>
              {backfillResult && (
                <p className="text-xs text-muted-foreground">
                  {backfillResult}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex rounded-lg border border-border overflow-hidden mb-4 w-fit">
        <button
          onClick={() => setTab("all")}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            tab === "all"
              ? "bg-primary text-primary-foreground"
              : "bg-card hover:bg-muted text-muted-foreground"
          }`}
        >
          All Apartments
        </button>
        <button
          onClick={() => setTab("itinerary")}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            tab === "itinerary"
              ? "bg-primary text-primary-foreground"
              : "bg-card hover:bg-muted text-muted-foreground"
          }`}
        >
          Daily Itinerary
        </button>
      </div>

      {tab === "all" ? (
        <MapViewLazy apartments={apartments} />
      ) : (
        <ItineraryMapLazy initialDate={dateParam} />
      )}
    </main>
  );
}
