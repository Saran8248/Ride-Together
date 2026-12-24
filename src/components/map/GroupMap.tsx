"use client";

import dynamic from "next/dynamic";
import React from "react";
import { MapPin } from "lucide-react";
import { GroupMapProps } from "./types";

const hasGoogleMapsKey = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);

const MapPlaceholder = () => (
  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-100 text-slate-500">
    <MapPin className="h-8 w-8 animate-pulse text-slate-400" />
    <span className="text-sm font-medium">Loading interactive group map…</span>
  </div>
);

const DynamicLeafletMap = dynamic(() => import("./LeafletGroupMap"), {
  ssr: false,
  loading: MapPlaceholder,
});

const DynamicGoogleMap = dynamic(() => import("./GoogleGroupMap"), {
  ssr: false,
  loading: MapPlaceholder,
});

export function GroupMap(props: GroupMapProps) {
  if (hasGoogleMapsKey) {
    return <DynamicGoogleMap {...props} />;
  }
  return <DynamicLeafletMap {...props} />;
}

export const ACTIVE_MAP_PROVIDER = hasGoogleMapsKey
  ? "Google Maps"
  : "OpenStreetMap (Leaflet)";
