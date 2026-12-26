"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";
import { RoutePoint, TripRoute } from "@/lib/types";
import {
  GeolocationFix,
  PlaceSuggestion,
  QUICK_ROUTE_PRESETS,
  acquireBestPosition,
  fetchDrivingRoute,
  formatDuration,
  formatRouteDistance,
  reverseGeocodeDetailed,
  searchPlaces,
} from "@/lib/routing";

const RoutePreviewMap = dynamic(() => import("./RoutePreviewMapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 w-full items-center justify-center rounded-xl bg-slate-200 text-xs text-slate-600">
      Loading street map…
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

  const [startFullAddress, setStartFullAddress] = useState<string | null>(null);
  const [endFullAddress, setEndFullAddress] = useState<string | null>(null);
  const [gpsFix, setGpsFix] = useState<GeolocationFix | null>(null);
  const [gpsProgress, setGpsProgress] = useState<number | null>(null);

  const [activeField, setActiveField] = useState<"start" | "end">("start");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [routing, setRouting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRequestRef = useRef(0);

  useEffect(
    () => () => {
      searchRequestRef.current += 1;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    []
  );

  // Proximity bias anchor: prefer Start pin, then last known GPS fix
  const biasCoords = startPoint
    ? { latitude: startPoint.latitude, longitude: startPoint.longitude }
    : gpsFix
    ? { latitude: gpsFix.latitude, longitude: gpsFix.longitude }
    : null;

  // Immediately emit Start/End synchronously so fast submits never drop the route,
  // then upgrade seamlessly to the road-following OSRM driving polyline.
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
  }, [
    startPoint?.latitude,
    startPoint?.longitude,
    startPoint?.name,
    endPoint?.latitude,
    endPoint?.longitude,
    endPoint?.name,
  ]);

  const handleSearch = (query: string, field: "start" | "end") => {
    const requestId = ++searchRequestRef.current;
    setActiveField(field);
    setSearchMessage(null);
    setSuggestions([]);
    if (field === "start") {
      setStartQuery(query);
      setStartPoint(null);
      setStartFullAddress(null);
      setGpsFix(null);
    } else {
      setEndQuery(query);
      setEndPoint(null);
      setEndFullAddress(null);
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const results = await searchPlaces(trimmed, biasCoords);
        if (requestId !== searchRequestRef.current) return;
        setSuggestions(results);
        if (results.length === 0) {
          setSearchMessage("No exact match found. Try adding your city name or tap the map.");
        }
      } finally {
        if (requestId === searchRequestRef.current) setSearching(false);
      }
    }, 320);
  };

  const selectSuggestion = (place: PlaceSuggestion) => {
    searchRequestRef.current += 1;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSearching(false);
    const point: RoutePoint = {
      name: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
    };
    if (activeField === "start") {
      setStartPoint(point);
      setStartQuery(place.name);
      setStartFullAddress(place.displayName);
      setGpsFix(null);
      if (!endPoint) setActiveField("end");
    } else {
      setEndPoint(point);
      setEndQuery(place.name);
      setEndFullAddress(place.displayName);
    }
    setSuggestions([]);
    setSearchMessage(null);
  };

  const applyCoordinatePoint = async (
    type: "start" | "end",
    lat: number,
    lng: number,
    isDrag = false
  ) => {
    searchRequestRef.current += 1;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSearching(false);
    const addr = await reverseGeocodeDetailed(lat, lng);
    const point: RoutePoint = { name: addr.shortName, latitude: lat, longitude: lng };
    if (type === "start") {
      setStartPoint(point);
      setStartQuery(addr.shortName);
      setStartFullAddress(addr.fullAddress);
      if (isDrag) setGpsFix(null); // Manually adjusted = exact user-chosen spot
      if (!endPoint && !isDrag) setActiveField("end");
    } else {
      setEndPoint(point);
      setEndQuery(addr.shortName);
      setEndFullAddress(addr.fullAddress);
    }
    setSuggestions([]);
    setSearchMessage(null);
  };

  const handleUseMyLocation = async () => {
    searchRequestRef.current += 1;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSearching(false);
    setSuggestions([]);
    setLocationError(null);
    setLocating(true);
    setGpsProgress(null);
    try {
      const fix = await acquireBestPosition({
        maxWaitMs: 6500,
        targetAccuracyMeters: 25,
        onProgress: (interim) => {
          setGpsProgress(interim.accuracyMeters);
        },
      });
      setGpsFix(fix);
      const addr = await reverseGeocodeDetailed(fix.latitude, fix.longitude);
      setStartPoint({
        name: addr.shortName,
        latitude: fix.latitude,
        longitude: fix.longitude,
      });
      setStartQuery(addr.shortName);
      setStartFullAddress(addr.fullAddress);
      setActiveField("end");
      setSuggestions([]);
      setSearchMessage(null);
    } catch (err) {
      const geoErr = err as { code?: number };
      setLocationError(
        geoErr?.code === 1
          ? "Location permission denied. Allow location in browser settings, search your city, or tap the map."
          : "Could not get an accurate GPS fix right now. Search your area or drag the pin on the map."
      );
    } finally {
      setLocating(false);
      setGpsProgress(null);
    }
  };

  const applyPreset = (preset: (typeof QUICK_ROUTE_PRESETS)[number]) => {
    searchRequestRef.current += 1;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSearching(false);
    setStartPoint(preset.start);
    setEndPoint(preset.end);
    setStartQuery(preset.start.name);
    setEndQuery(preset.end.name);
    setStartFullAddress(preset.start.name);
    setEndFullAddress(preset.end.name);
    setGpsFix(null);
    setSuggestions([]);
    setSearchMessage(null);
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

  const startUnpinned = startQuery.trim().length > 0 && !startPoint;
  const endUnpinned = endQuery.trim().length > 0 && !endPoint;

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
              placeholder="Start location (search area + city)"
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
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-70"
            title="Refines fresh GPS/Wi-Fi fixes for up to 6s for best accuracy"
            data-testid="use-current-location-btn"
          >
            {locating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {gpsProgress ? `Refining ±${gpsProgress}m…` : "Locating…"}
              </>
            ) : (
              <>
                <LocateFixed className="h-3.5 w-3.5" />
                Use my location
              </>
            )}
          </button>
        </div>

        {/* GPS accuracy & full verified address pill */}
        {gpsFix && startPoint && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
              gpsFix.quality === "high"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
          >
            {gpsFix.quality === "high" ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
            )}
            <div className="min-w-0">
              <p className="font-semibold">
                {gpsFix.quality === "high"
                  ? `High accuracy (±${gpsFix.accuracyMeters} m)`
                  : `Approximate location (±${gpsFix.accuracyMeters} m · laptop Wi-Fi/IP)`}
              </p>
              {startFullAddress && (
                <p className="truncate text-[10px] opacity-85">{startFullAddress}</p>
              )}
              {gpsFix.quality !== "high" && (
                <p className="mt-0.5 font-medium">
                  If the green pin is slightly off, drag it on the map below onto your exact
                  spot.
                </p>
              )}
            </div>
          </div>
        )}

        {locationError && (
          <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
            {locationError}
          </p>
        )}

        {/* Destination input */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700">
            <Flag className="h-3.5 w-3.5" />
          </div>
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Destination (search area + city, e.g. Papakudi, Chennai)"
              value={endQuery}
              onFocus={() => setActiveField("end")}
              onChange={(e) => handleSearch(e.target.value, "end")}
              className="w-full min-h-10 rounded-xl border border-slate-300 bg-white pl-3 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              data-testid="route-end-input"
            />
            {(startPoint || endPoint || startQuery || endQuery) && (
              <button
                type="button"
                onClick={() => {
                  setStartPoint(null);
                  setEndPoint(null);
                  setStartQuery("");
                  setEndQuery("");
                  setStartFullAddress(null);
                  setEndFullAddress(null);
                  setGpsFix(null);
                  setSuggestions([]);
                  setSearchMessage(null);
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

        {(startUnpinned || endUnpinned) && suggestions.length === 0 && !searching && (
          <p className="text-[11px] font-medium text-amber-800">
            Pick a place from the search dropdown or tap/drag directly on the map below to pin{" "}
            {startUnpinned ? "Start" : "Destination"}.
          </p>
        )}

        {endFullAddress && endPoint && (
          <p className="truncate px-1 text-[10px] text-slate-500">
            Destination: {endFullAddress}
          </p>
        )}

        {/* Autocomplete dropdown with distance-away labels */}
        {(searching || suggestions.length > 0 || searchMessage) && (
          <div className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
            {searching ? (
              <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-500">
                <Search className="h-3.5 w-3.5 animate-pulse" />
                Searching places near you…
              </div>
            ) : suggestions.length > 0 ? (
              <ul className="divide-y divide-slate-100">
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => selectSuggestion(s)}
                      className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-violet-50"
                    >
                      <div className="flex min-w-0 items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{s.name}</p>
                          <p className="truncate text-[11px] text-slate-500">
                            {s.displayName}
                          </p>
                        </div>
                      </div>
                      {typeof s.distanceMeters === "number" && (
                        <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                          {formatRouteDistance(s.distanceMeters)}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-2 text-xs text-slate-500">{searchMessage}</p>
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

      {/* Crisp daylight interactive street map (tap to place OR drag pins to fine-tune!) */}
      <div className="overflow-hidden rounded-2xl border border-slate-300 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3 py-2 text-[11px] text-slate-300">
          <span>
            Tap map to drop{" "}
            <strong className={activeField === "start" ? "text-emerald-400" : "text-rose-400"}>
              {activeField === "start" ? "Start" : "Destination"}
            </strong>{" "}
            · drag pins to adjust exact spot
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
        <div className={compact ? "h-56" : "h-72"}>
          <RoutePreviewMap
            start={startPoint}
            end={endPoint}
            startAccuracyMeters={gpsFix?.accuracyMeters ?? null}
            polyline={value?.polyline || []}
            onMapClick={(lat, lng) => void applyCoordinatePoint(activeField, lat, lng, false)}
            onDragPoint={(type, lat, lng) => void applyCoordinatePoint(type, lat, lng, true)}
          />
        </div>
      </div>
    </div>
  );
}
