"use client";

import React, { useEffect, useRef, useState } from "react";
import { GroupMapProps } from "./types";
import { getInitials, getStatusMeta } from "@/lib/validation";

const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";

const DARK_MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: "geometry", stylers: [{ color: "#12151e" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#12151e" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#8a94a6" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#232836" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#32384c" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0b1220" }] },
];

let googleMapsLoaderPromise: Promise<void> | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.maps) return Promise.resolve();
  if (googleMapsLoaderPromise) return googleMapsLoaderPromise;

  googleMapsLoaderPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Maps JavaScript API."));
    document.head.appendChild(script);
  });

  return googleMapsLoaderPromise;
}

export default function GoogleGroupMap({
  riders,
  route,
  theme = "dark",
  selectedUid,
  onSelectRider,
  focusTrigger,
  cameraMode = "follow",
  onUserPan,
}: GroupMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const routePolylineRef = useRef<google.maps.Polyline | null>(null);
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);
  const didFitRef = useRef(false);
  const onUserPanRef = useRef(onUserPan);
  useEffect(() => {
    onUserPanRef.current = onUserPan;
  }, [onUserPan]);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadGoogleMapsScript(GOOGLE_MAPS_KEY)
      .then(() => {
        if (!active || !containerRef.current || mapRef.current) return;
        mapRef.current = new google.maps.Map(containerRef.current, {
          center: { lat: 13.22, lng: 77.63 },
          zoom: 11,
          styles: theme === "dark" ? DARK_MAP_STYLE : [],
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        infoWindowRef.current = new google.maps.InfoWindow();
        mapRef.current.addListener("dragstart", () => {
          onUserPanRef.current?.();
        });
      })
      .catch((err) => {
        if (active) setLoadError(err instanceof Error ? err.message : "Map failed to load");
      });

    const markersMap = markersRef.current;
    return () => {
      active = false;
      markersMap.forEach((m) => m.setMap(null));
      markersMap.clear();
      routePolylineRef.current?.setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mapRef.current?.setOptions({ styles: theme === "dark" ? DARK_MAP_STYLE : [] });
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;
    routePolylineRef.current?.setMap(null);
    if (!route?.polyline?.length) return;

    routePolylineRef.current = new google.maps.Polyline({
      path: route.polyline.map(([lat, lng]) => ({ lat, lng })),
      geodesic: true,
      strokeColor: theme === "dark" ? "#C4B5FD" : "#7C3AED",
      strokeOpacity: 0.95,
      strokeWeight: 6,
      map,
    });
  }, [route, theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;

    const activeUids = new Set<string>();
    const bounds = new google.maps.LatLngBounds();
    let count = 0;

    for (const rider of riders) {
      if (!rider.location || rider.effectiveStatus === "not_sharing") continue;
      const uid = rider.member.uid;
      activeUids.add(uid);

      const pos = { lat: rider.location.latitude, lng: rider.location.longitude };
      bounds.extend(pos);
      count++;

      const meta = getStatusMeta(rider.effectiveStatus);
      const isSelected = uid === selectedUid;
      const existing = markersRef.current.get(uid);

      const icon: google.maps.Symbol = {
        path: rider.isCurrentUser
          ? google.maps.SymbolPath.FORWARD_CLOSED_ARROW
          : google.maps.SymbolPath.CIRCLE,
        fillColor: rider.isCurrentUser ? "#7C3AED" : rider.member.avatarColor,
        fillOpacity:
          rider.effectiveStatus === "unavailable"
            ? 0.5
            : rider.effectiveStatus === "stale"
            ? 0.8
            : 1,
        strokeColor: isSelected ? "#FFFFFF" : meta.markerColor,
        strokeWeight: isSelected ? 4 : 3,
        scale: rider.isCurrentUser ? 8 : isSelected ? 18 : 15,
        rotation: rider.isCurrentUser ? rider.location.headingDegrees || 0 : 0,
      };

      const label: google.maps.MarkerLabel | undefined = rider.isCurrentUser
        ? undefined
        : {
            text: getInitials(rider.member.displayName),
            color: "#FFFFFF",
            fontSize: "11px",
            fontWeight: "700",
          };

      if (existing) {
        existing.setPosition(pos);
        existing.setIcon(icon);
        if (label) existing.setLabel(label);
      } else {
        const marker = new google.maps.Marker({
          position: pos,
          map,
          icon,
          label,
          title: `${rider.member.displayName} (${meta.label})`,
        });
        marker.addListener("click", () => {
          onSelectRider(uid);
          infoWindowRef.current?.setContent(
            `<div style="font-family:Inter,sans-serif;font-size:13px;color:#0f172a;"><strong>${rider.member.displayName}</strong><br/>${rider.member.bikeLabel ? `${rider.member.bikeLabel}<br/>` : ""}${meta.label} · ${rider.formattedUpdated}</div>`
          );
          infoWindowRef.current?.open({ map, anchor: marker });
        });
        markersRef.current.set(uid, marker);
      }
    }

    markersRef.current.forEach((marker, uid) => {
      if (!activeUids.has(uid)) {
        marker.setMap(null);
        markersRef.current.delete(uid);
      }
    });

    const selfRider = riders.find((r) => r.isCurrentUser && r.location);
    if (cameraMode === "follow" && selfRider?.location && !selectedUid) {
      map.panTo({ lat: selfRider.location.latitude, lng: selfRider.location.longitude });
      if ((map.getZoom() || 0) < 15) map.setZoom(16);
      didFitRef.current = true;
      return;
    }

    if (!didFitRef.current && count > 0) {
      if (count === 1) {
        map.setCenter(bounds.getCenter());
        map.setZoom(14);
      } else {
        map.fitBounds(bounds, 56);
      }
      didFitRef.current = true;
    }
  }, [riders, selectedUid, onSelectRider, cameraMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || focusTrigger === 0 || !window.google?.maps) return;

    if (selectedUid) {
      const target = riders.find((r) => r.member.uid === selectedUid && r.location);
      if (target?.location) {
        map.panTo({ lat: target.location.latitude, lng: target.location.longitude });
        map.setZoom(14);
        return;
      }
    }

    const bounds = new google.maps.LatLngBounds();
    let count = 0;
    for (const r of riders) {
      if (r.location && r.effectiveStatus !== "not_sharing") {
        bounds.extend({ lat: r.location.latitude, lng: r.location.longitude });
        count++;
      }
    }
    if (route?.start) {
      bounds.extend({ lat: route.start.latitude, lng: route.start.longitude });
      count++;
    }
    if (route?.end) {
      bounds.extend({ lat: route.end.latitude, lng: route.end.longitude });
      count++;
    }
    if (count > 0) map.fitBounds(bounds, 64);
  }, [focusTrigger, selectedUid, riders, route]);

  if (loadError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-900 p-6 text-center text-sm text-slate-300">
        {loadError}
      </div>
    );
  }

  return <div ref={containerRef} className="h-full w-full" data-testid="group-map-canvas" />;
}
