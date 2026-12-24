"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Flag, Loader2, LocateFixed, MapPin, Navigation, Search, X } from "lucide-react";
import { RoutePoint, TripRoute } from "@/lib/types";
import {
  PlaceSuggestion,
  QUICK_ROUTE_PRESETS,
  fetchDrivingRoute,
  formatDuration,
  formatRouteDistance,
  reverseGeocode,
  searchPlaces,
} from "@/lib/routing";

const RoutePreviewMap = dynamic(() => import("./RoutePreviewMapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 w-full items-center justify-center rounded-xl bg-slate-900 text-xs text-slate-400">
      Loading route preview map…
    </div>
  ),
});

interface RouteLocationPickerProps {
  value: TripRoute | null;
  onChange: (route: TripRoute | null) => void;
  compact?: boolean;
}

export function RouteLocationPicker({
  value,
  onChange,
  compact = false,
}: RouteLocationPickerProps) {
  const [startQuery, setStartQuery] = useState(value?.start?.name || "");
  const [endQuery, setEndQuery] = useState(value?.end?.name || "");
  const [startPoint, setStartPoint] = useState<RoutePoint | null>(value?.start || null);
  const [endPoint, setEndPoint] = useState<RoutePoint | null>(value?.end || null);

  const [activeField, setActiveField] = useState<"start" | "end">("start");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [routing, setRouting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync driving route whenever both start and end are chosen.
  // Immediately emit a valid fallback route synchronously so fast submits never drop Start/End!
  useEffect(() => {
    if (!startPoint || !endPoint) {
      if (startPoint || endPoint) {
        onChange({
          start: startPoint,
          end: endPoint,
          distanceMeters: null,
          durationSeconds: null,
          polyline: [],
        });
      }
      return;
    }

    onChange({
      start: startPoint,
      end: endPoint,
      distanceMeters: null,
      durationSeconds: null,
      polyline: [
        [startPoint.latitude, startPoint.longitude],
        [endPoint.latitude, endPoint.longitude],
      ],
    });

    let cancelled = false;
    setRouting(true);
    fetchDrivingRoute(startPoint, endPoint)
      .then((route) => {
        if (!cancelled) onChange(route);
      })
      .finally(() => {
        if (!cancelled) setRouting(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPoint?.latitude, startPoint?.longitude, startPoint?.name, endPoint?.latitude, endPoint?.longitude, endPoint?.name]);

  const handleSearch = (query: string, field: "start" | "end") => {
    setActiveField(field);
    if (field === "start") {
      setStartQuery(query);
      if (!query.trim()) setStartPoint(null);
    } else {
      setEndQuery(query);
      if (!query.trim()) setEndPoint(null);
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.trim().length < 3) {
      setSuggestions([]);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      const results = await searchPlaces(query);
      setSuggestions(results);
      setSearching(false);
    }, 380);
  };

  const selectSuggestion = (place: PlaceSuggestion) => {
    const point: RoutePoint = {
      name: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
    };
    if (activeField === "start") {
      setStartPoint(point);
      setStartQuery(place.name);
      if (!endPoint) setActiveField("end");
    } else {
      setEndPoint(point);
      setEndQuery(place.name);
    }
    setSuggestions([]);
  };

  const handleMapClick = async (lat: number, lng: number) => {
    const placeName = await reverseGeocode(lat, lng);
    const point: RoutePoint = { name: placeName, latitude: lat, longitude: lng };
    if (activeField === "start") {
      setStartPoint(point);
      setStartQuery(placeName);
      setActiveField("end");
    } else {
      setEndPoint(point);
      setEndQuery(placeName);
    }
  };

  const handleUseMyLocation = () => {
    setLocationError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationError("Geolocation is not supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const name = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
        const point: RoutePoint = {
          name,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        setStartPoint(point);
        setStartQuery(name);
        setActiveField("end");
        setLocating(false);
      },
      (err) => {
        setLocationError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Search for your start city or tap the map instead."
            : "Could not get your GPS location right now. Try searching or tapping the map."
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  };

  const applyPreset = (preset: (typeof QUICK_ROUTE_PRESETS)[number]) => {
    setStartPoint(preset.start);
    setEndPoint(preset.end);
    setStartQuery(preset.start.name);
    setEndQuery(preset.end.name);
    setSuggestions([]);
    onChange({
      start: preset.start,
      end: preset.end,
      distanceMeters: null,
      durationSeconds: null,
      polyline: [
        [preset.start.latitude, preset.start.longitude],
        [preset.end.latitude, preset.end.longitude],
      ],
    });
  };

  return (
    <div className="space-y-3">
      {/* Start / End inputs styled like Google Maps directions */}
      <div className="relative space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Navigation className="h-3.5 w-3.5" />
            </div>
            <input
              type="text"
              placeholder="Start location (search any place or tap map)"
              value={startQuery}
              onFocus={() => setActiveField("start")}
              onChange={(e) => handleSearch(e.target.value, "start")}
              className="w-full min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              data-testid="route-start-input"
            />
          </div>
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={locating}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-55"
            title="Use my current GPS location as Start"
            data-testid="use-current-location-btn"
          >
            {locating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5" />
            )}
            Use my location
          </button>
        </div>

        {locationError && (
          <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
            {locationError}
          </p>
        )}

        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700">
            <Flag className="h-3.5 w-3.5" />
          </div>
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="End / destination (search or tap map)"
              value={endQuery}
              onFocus={() => setActiveField("end")}
              onChange={(e) => handleSearch(e.target.value, "end")}
              className="w-full min-h-10 rounded-xl border border-slate-300 bg-white pl-3 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              data-testid="route-end-input"
            />
            {(startPoint || endPoint) && (
              <button
                type="button"
                onClick={() => {
                  setStartPoint(null);
                  setEndPoint(null);
                  setStartQuery("");
                  setEndQuery("");
                  onChange(null);
                }}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                title="Clear route"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Autocomplete dropdown */}
        {(searching || suggestions.length > 0) && (
          <div className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
            {searching ? (
              <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-500">
                <Search className="h-3.5 w-3.5 animate-pulse" />
                Searching places…
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => selectSuggestion(s)}
                      className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-violet-50"
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{s.name}</p>
                        <p className="truncate text-[11px] text-slate-500">{s.displayName}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Quick presets */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-medium text-slate-500">Quick routes:</span>
          {QUICK_ROUTE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-violet-400 hover:bg-violet-50 hover:text-violet-800"
              data-testid={`preset-${preset.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive route preview map */}
      <div className="overflow-hidden rounded-2xl border border-slate-300 shadow-sm">
        <div className="flex items-center justify-between bg-slate-900 px-3 py-2 text-[11px] text-slate-300">
          <span>
            Tap map to drop{" "}
            <strong className={activeField === "start" ? "text-emerald-400" : "text-rose-400"}>
              {activeField === "start" ? "Start pin" : "Destination pin"}
            </strong>
          </span>
          {routing ? (
            <span className="inline-flex items-center gap-1 text-violet-300">
              <Loader2 className="h-3 w-3 animate-spin" />
              Routing…
            </span>
          ) : value?.distanceMeters ? (
            <span className="font-semibold text-violet-300 tabular-nums">
              {formatRouteDistance(value.distanceMeters)} · ~{formatDuration(value.durationSeconds)}
            </span>
          ) : null}
        </div>
        <div className={compact ? "h-52" : "h-64"}>
          <RoutePreviewMap
            start={startPoint}
            end={endPoint}
            polyline={value?.polyline || []}
            onMapClick={handleMapClick}
          />
        </div>
      </div>
    </div>
  );
}
