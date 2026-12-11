"use client";

import { staticMapUrl } from "@/lib/gateways/maps";
interface MiniMapPreviewProps {
  lat: number;
  lng: number;
}

export function MiniMapPreview({ lat, lng }: MiniMapPreviewProps) {
  const mapUrl = staticMapUrl(lat, lng);
  if (!mapUrl) return null;

  return (
    <div
      className="relative aspect-[2/1] w-full overflow-hidden rounded-md bg-muted"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mapUrl}
        alt="Apartment location map"
        loading="lazy"
        className="w-full h-full object-cover"
      />
    </div>
  );
}
